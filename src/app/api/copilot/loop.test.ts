import { describe, expect, it, vi } from 'vitest';
import { runCopilotLoop, type CopilotEvent } from './loop';

describe('runCopilotLoop (OpenAI tool-calling)', () => {
  it('supports an additive run identity event', () => {
    const event: CopilotEvent = {
      type: 'run',
      run_id: '00000000-0000-0000-0000-000000000001',
    };

    expect(event.type).toBe('run');
  });

  it('executes a tool_call then emits a verdict without owning the route terminal event', async () => {
    const model = vi.fn()
      .mockResolvedValueOnce({
        content: '先看雷达。',
        toolCalls: [{ id: 'tc1', name: 'radar', arguments: { ticker: 'NVDA' } }],
        finishReason: 'tool_calls',
      })
      .mockResolvedValueOnce({
        content: '结论。\n```json\n{"ticker":"NVDA","rating":"增持","positionPct":5}\n```',
        toolCalls: [],
        finishReason: 'stop',
      });
    const runTool = vi.fn().mockResolvedValue({ price: 1000, bias: 'bull' });
    const events: CopilotEvent[] = [];
    await runCopilotLoop({ ticker: 'NVDA', model, runTool, maxHops: 5, onEvent: (e) => events.push(e) });

    expect(runTool).toHaveBeenCalledWith('radar', { ticker: 'NVDA' });
    const types = events.map((e) => e.type);
    expect(types).toContain('tool_call');
    expect(types).toContain('tool_result');
    expect(types).toContain('verdict');
    const verdict = events.find((e) => e.type === 'verdict') as any;
    expect(verdict.data.rating).toBe('增持');
    expect(types).not.toContain('done');
    expect(types).not.toContain('error');

    // The assistant tool_calls message must serialize arguments as a JSON string,
    // and a `tool` result message must follow with the matching tool_call_id.
    const secondCallMessages = model.mock.calls[1][0];
    const asst = secondCallMessages.find((m: any) => m.role === 'assistant' && m.tool_calls);
    expect(asst.tool_calls[0].function.arguments).toBe('{"ticker":"NVDA"}');
    const toolMsg = secondCallMessages.find((m: any) => m.role === 'tool');
    expect(toolMsg.tool_call_id).toBe('tc1');
  });

  it('starts independent tool calls from the same model turn concurrently', async () => {
    const model = vi.fn()
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          { id: 'tc-quote', name: 'quote', arguments: { ticker: 'NVDA' } },
          { id: 'tc-radar', name: 'radar', arguments: { ticker: 'NVDA' } },
        ],
        finishReason: 'tool_calls',
      })
      .mockResolvedValueOnce({
        content: '完成。',
        toolCalls: [],
        finishReason: 'stop',
      });
    const started: string[] = [];
    const release: Array<() => void> = [];
    const runTool = vi.fn((name: string) => new Promise((resolve) => {
      started.push(name);
      release.push(() => resolve({ ok: true }));
    }));

    const pending = runCopilotLoop({
      ticker: 'NVDA',
      model,
      runTool,
      maxHops: 5,
      onEvent: () => {},
    });

    await vi.waitFor(() => expect(started).toEqual(['quote', 'radar']));
    release.forEach((resolve) => resolve());
    await pending;
  });

  it('throws max-hop exhaustion to the route without emitting terminal events', async () => {
    const model = vi.fn().mockResolvedValue({
      content: '', toolCalls: [{ id: 'x', name: 'radar', arguments: { ticker: 'NVDA' } }], finishReason: 'tool_calls',
    });
    const events: CopilotEvent[] = [];
    await expect(runCopilotLoop({
      ticker: 'NVDA',
      model,
      runTool: async () => ({}),
      maxHops: 2,
      onEvent: (e) => events.push(e),
    })).rejects.toThrow('model hop budget exhausted');
    expect(model).toHaveBeenCalledTimes(2);
    expect(events.some((event) => event.type === 'error')).toBe(false);
    expect(events.some((event) => event.type === 'done')).toBe(false);
  });

  it('throws an empty final response to the route without emitting terminal events', async () => {
    const events: CopilotEvent[] = [];
    await expect(runCopilotLoop({
      ticker: 'NVDA',
      model: async () => ({ content: '', toolCalls: [], finishReason: 'length' }),
      runTool: async () => ({}),
      maxHops: 2,
      onEvent: (event) => events.push(event),
    })).rejects.toThrow('empty response');

    expect(events.some((event) => event.type === 'error')).toBe(false);
    expect(events.some((event) => event.type === 'done')).toBe(false);
  });
});

it('traces full tool results in call order while keeping model JSON valid', async () => {
  const onStep = vi.fn();
  const onEvent = vi.fn();
  const long = 'x'.repeat(7000);
  const calls = ['slow', 'fast'].map((name) => ({ id: name, name, arguments: {} }));
  const model = vi.fn()
    .mockResolvedValueOnce({ content: '', toolCalls: calls, finishReason: 'tool_calls' })
    .mockResolvedValueOnce({ content: 'ok', toolCalls: [], finishReason: 'stop' });
  let release!: () => void;
  const slow = new Promise<void>((resolve) => { release = resolve; });
  await runCopilotLoop({
    ticker: 'NVDA', maxHops: 3, model, onStep, onEvent,
    runTool: async (name) => {
      if (name === 'fast') {
        release();
        throw new Error('offline');
      }
      await slow;
      return long;
    },
  });
  expect(onEvent.mock.calls.filter(([e]) => e.type === 'tool_result').map(([e]) => e.name)).toEqual(['fast', 'slow']);
  expect(onStep.mock.calls).toEqual([
    ['model_turn', null, { hop: 0, content: '', tool_calls: calls.map(({ name }) => ({ name, arguments: {} })), finish_reason: 'tool_calls' }],
    ['tool_call', 'slow', { id: 'slow', arguments: {} }],
    ['tool_call', 'fast', { id: 'fast', arguments: {} }],
    ['tool_result', 'slow', { id: 'slow', ok: true, result: long }],
    ['tool_result', 'fast', { id: 'fast', ok: false, result: { error: 'Error: offline' } }],
    ['model_turn', null, { hop: 1, content: 'ok', tool_calls: [], finish_reason: 'stop' }],
  ]);
  expect(JSON.parse(model.mock.calls[1][0][2].content)).toBeNull();
});

it('continues when the trace hook throws', async () => {
  const onEvent = vi.fn();
  await runCopilotLoop({
    ticker: 'NVDA', maxHops: 1, onEvent, onStep: () => { throw new Error('offline'); },
    model: async () => ({ content: 'ok', toolCalls: [], finishReason: 'stop' }),
    runTool: vi.fn(),
  });
  expect(onEvent).toHaveBeenCalledWith({ type: 'token', text: 'ok' });
});

it('keeps full references in trace and sends only whole rows to the model',async()=>{
 const model=vi.fn().mockResolvedValueOnce({content:'',toolCalls:[{id:'t',name:'financials',arguments:{}}],finishReason:'tool_calls'})
   .mockResolvedValueOnce({content:'done',toolCalls:[],finishReason:'stop'});
 const onStep=vi.fn();
 const pack={tool:'financials',omitted:0,rows:Array.from({length:400},(_,i)=>({
   handle:'F'+(i+1),label:'Synthetic Company Revenue',value_text:'12.340',unit:'USD',period:'2026',grade:'value',ref:{id:'secret'},
 }))};
 await runCopilotLoop({ticker:'TEST',model,onStep,runTool:async()=>pack,maxHops:5,onEvent:vi.fn()});
 expect(onStep).toHaveBeenCalledWith('tool_result','financials',expect.objectContaining({result:pack}));
 const content=model.mock.calls[1][0][2].content;
 expect(content).not.toContain('secret');
 expect(content.length).toBeGreaterThan(6000);
 expect(content.length).toBeLessThanOrEqual(16000);
 expect(content).toMatch(/值级\n（另有 \d+ 行未列出）$/);
});
