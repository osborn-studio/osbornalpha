# research

## Evidence

A retrieved artifact and its source, location and integrity metadata.

一次取数取得的原始材料及来源、定位和完整性元数据。

`extension_reason` — Uses W3C PROV-O for provenance and W3C Web Annotation selectors for evidence location.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `adapter_version` | `string` | — | Version of the adapter used to retrieve the evidence. | 取回证据所用适配器的版本。 |  |
| `content_hash` | `string` | ✓ | Digest of the retrieved content bytes. | 所取原始内容字节的摘要。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `locator` | `string` | — | Location within the retrieved content, such as a page or row. | 在取回内容中的定位，如页或行。 |  |
| `media_type` | `string` | — | IANA media type of the content. | 内容的 IANA 媒体类型。 |  |
| `retrieved_at` | `string` | ✓ | Time at which the source content was retrieved. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 取回源内容的时刻。 |  |
| `source` | `string` | ✓ | Source from which the artifact was retrieved. Identifier of Source. / 引用 Source 的标识符。 | 取得该材料的数据来源。 |  |
| `storage_ref` | `string` | — | Reference for locating the stored evidence artifact. | 用于定位已存证据材料的引用。 |  |

## Judgment

A research claim with a versioned method, evidence inputs and a testable outcome.

带版本化方法、证据输入和可检验结果的研究判断。

`extension_reason` — Uses W3C PROV-O for input derivation and traceability while adding local falsification and settlement semantics.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `as_of` | `string` | — | Information cutoff time of the research judgment. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 研究判断所用信息的截止时刻。 |  |
| `falsifiable_condition` | `string` | — | Condition under which the claim would be disproved. | 可以证伪该判断的条件。 |  |
| `horizon_end` | `string` | — | End date of the claim evaluation horizon. ISO 8601 date string. / ISO 8601 日期字符串。 | 判断检验期间的结束日期。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `input_snapshot_hash` | `string` | — | Digest of the versioned inputs used by the judgment. | 判断所用版本化输入快照的摘要。 |  |
| `methodology` | `string` | ✓ | Versioned method used to reach the claim. Identifier of Methodology. / 引用 Methodology 的标识符。 | 得出判断时所用的方法版本。 |  |
| `settled_at` | `string` | — | Time at which the evaluation outcome was recorded. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 记录检验结论的时刻。 |  |
| `settlement_status` | `SettlementStatus` | — | Outcome or current state of claim evaluation. | 判断检验的结果或当前状态。 |  |
| `statement` | `string` | — | Text stating the research claim. | 陈述研究判断的文本。 |  |
| `subject` | `SubjectRef` | ✓ | Typed subject of the research claim. | 研究判断所针对的带类型主体。 |  |
| `value_text` | `string` | — | Text representation of the judgment result. | 判断结果的文本表示。 |  |

## Licence

The licence and display terms for a dataset from a particular source.

某来源特定数据集的许可与展示条件。

`extension_reason` — Uses W3C ODRL as a reference for permitted uses and policy terms.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `confirmed_at` | `string` | — | Time at which the applicable terms were confirmed. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 适用条款的确认时刻。 |  |
| `dataset` | `string` | ✓ | Dataset designation covered by the licence. | 许可所覆盖的数据集标记。 |  |
| `display_scope` | `DisplayScope` | — | Audience permitted to see dataset content. | 允许展示数据集内容的受众范围。 |  |
| `expires_at` | `string` | — | Time at which the licence expires. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 许可失效时刻。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `source` | `string` | ✓ | Data source supplying the licensed dataset. Identifier of Source. / 引用 Source 的标识符。 | 提供被许可数据集的来源。 |  |
| `status` | `LicenceStatus` | — | Current state of the licence assessment. | 许可评估的当前状态。 |  |
| `terms_ref` | `string` | — | Reference to the applicable licence terms. | 适用许可条款的引用。 |  |

## Methodology

A versioned method used to produce a research judgment.

用于生成研究判断且有版本的方法。

`extension_reason` — Uses W3C PROV-O plan and versioned derivation concepts for local method tracking.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | Stable code grouping versions of the same method. | 关联同一方法各版本的稳定编码。 |  |
| `description` | `string` | — | Human-readable explanation of the method. | 便于阅读的方法说明。 |  |
| `formula_hash` | `string` | — | Digest of the versioned computational formula. | 带版本的计算公式摘要。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `published_at` | `string` | — | Time at which the publication was made available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 发布内容可得的时刻。 |  |
| `status` | `MethodologyStatus` | — | Publication lifecycle state of the method. | 方法的发布生命周期状态。 |  |
| `version` | `string` | ✓ | Version identifying the method definition. | 标识方法定义的版本号。 |  |

## ResearchReport

Metadata for an external research publication and its coverage.

外部研究报告的出版及覆盖元数据。

`extension_reason` — Uses Dublin Core bibliographic metadata for publication identity, contributors and coverage.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `analyst_names` | `string[]` | — | Names listed in the report's analyst byline. | 研报署名分析师的姓名。 |  |
| `available_at` | `string` | — | Earliest time at which this report and target price were available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该研报及目标价格最早可得的时刻。 |  |
| `document` | `string` | — | Document carrying the research report content. Identifier of Document. / 引用 Document 的标识符。 | 承载研报内容的文件。 |  |
| `evidence` | `string` | — | Evidence supporting the reported target price or other metadata. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑目标价格或其他元数据的证据。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `institution` | `string` | — | Institution responsible for publishing the report. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 负责发布研报的机构法人。 |  |
| `language` | `string` | — | BCP 47 language tag of the report. | 研报的 BCP 47 语言标签。 |  |
| `licence` | `string` | — | Licence governing access and display of the report. Identifier of Licence. / 引用 Licence 的标识符。 | 约束研报访问和展示的许可。 |  |
| `published_at` | `string` | — | Time at which the publication was made available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 发布内容可得的时刻。 |  |
| `rating` | `string` | — | Rating stated by the originating research institution. | 原发布机构给出的评级。 |  |
| `subjects` | `SubjectRef[]` | — | Typed subjects covered by the report. | 研报覆盖的带类型主体。 |  |
| `target_currency` | `string` | — | Currency of the target price. Identifier of Currency. / 引用 Currency 的标识符。 | 目标价格的计价货币。 |  |
| `target_price` | `string` | — | Price target stated in the report. Decimal string preserves precision. / 以十进制字符串保留精度。 | 研报给出的目标价格。 |  |
| `title` | `string` | — | Title as displayed on the publication. | 出版物上展示的标题。 |  |

## Source

A primary, supplier or derived origin of research data.

研究数据的一手、供应商或衍生来源。

`extension_reason` — Uses W3C DCAT and PROV-O for source identity and derivation.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | Local identifier of the data source. | 数据来源的本地标识。 |  |
| `homepage` | `string` | — | Public landing address of the data source. | 数据来源的公开主页地址。 |  |
| `kind` | `SourceKind` | — | Origin category of the data source. | 数据来源的性质类别。 |  |
| `name` | `string` | — | Human-readable display name. | 用于展示的可读名称。 |  |
| `operator` | `string` | — | Legal entity operating the data source. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 运营该数据来源的法人。 |  |
| `upstream` | `string` | — | Source from which this data source derives its content. Identifier of Source. / 引用 Source 的标识符。 | 该来源的上游数据来源。 |  |

## Topic

A versioned research theme with covered subjects and evidence.

带版本、覆盖主体及证据的研究专题。

`extension_reason` — Uses W3C SKOS topic concepts and PROV-O evidence relations to organize local research themes.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `evidence` | `string[]` | — | Evidence supporting the research topic. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑该研究专题的证据。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `published_at` | `string` | — | Time at which the publication was made available. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 发布内容可得的时刻。 |  |
| `status` | `TopicStatus` | — | Publication lifecycle state of the topic. | 专题的发布生命周期状态。 |  |
| `subjects` | `SubjectRef[]` | — | Typed subjects included in the research topic. | 研究专题涵盖的带类型主体。 |  |
| `title_en` | `string` | — | English title of the research topic. | 研究专题的英文标题。 |  |
| `title_zh` | `string` | — | Chinese title of the research topic. | 研究专题的中文标题。 |  |
| `version` | `number` | — | Revision number of the research topic. | 研究专题的修订序号。 |  |
