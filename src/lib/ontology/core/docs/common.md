# common

## Dataset

Top-level container for exchanging concrete ontology instances in one document.

在同一文档中交换具体本体实例的顶层容器。

`extension_reason` — Uses the LinkML tree-root container convention to validate heterogeneous instances together.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `accounts` | `Account[]` | — | Inlined Account records in this dataset. | 本数据集内嵌的账户记录。 |  |
| `brokers` | `Broker[]` | — | Inlined Broker records in this dataset. | 本数据集内嵌的经纪商记录。 |  |
| `classification_memberships` | `ClassificationMembership[]` | — | Inlined ClassificationMembership records in this dataset. | 本数据集内嵌的分类归属记录。 |  |
| `classification_schemes` | `ClassificationScheme[]` | — | Inlined ClassificationScheme records in this dataset. | 本数据集内嵌的分类体系记录。 |  |
| `classifiers` | `Classifier[]` | — | Inlined Classifier records in this dataset. | 本数据集内嵌的分类项记录。 |  |
| `concept_mappings` | `ConceptMapping[]` | — | Inlined ConceptMapping records in this dataset. | 本数据集内嵌的财务概念映射记录。 |  |
| `concepts` | `Concept[]` | — | Inlined Concept records in this dataset. | 本数据集内嵌的财务概念记录。 |  |
| `corporate_actions` | `CorporateAction[]` | — | Inlined CorporateAction records in this dataset. | 本数据集内嵌的公司行为记录。 |  |
| `countries` | `Country[]` | — | Inlined Country records in this dataset. | 本数据集内嵌的国家或地区记录。 |  |
| `currencies` | `Currency[]` | — | Inlined Currency records in this dataset. | 本数据集内嵌的货币记录。 |  |
| `debt_instruments` | `DebtInstrument[]` | — | Inlined DebtInstrument records in this dataset. | 本数据集内嵌的债务工具记录。 |  |
| `documents` | `Document[]` | — | Inlined Document records in this dataset. | 本数据集内嵌的文件记录。 |  |
| `economic_indicators` | `EconomicIndicator[]` | — | Inlined EconomicIndicator records in this dataset. | 本数据集内嵌的经济指标记录。 |  |
| `equity_instruments` | `EquityInstrument[]` | — | Inlined EquityInstrument records in this dataset. | 本数据集内嵌的股票工具记录。 |  |
| `evidence` | `Evidence[]` | — | Inlined Evidence records in this dataset. | 本数据集内嵌的证据记录。 |  |
| `exchanges` | `Exchange[]` | — | Inlined Exchange records in this dataset. | 本数据集内嵌的交易场所记录。 |  |
| `filings` | `Filing[]` | — | Inlined Filing records in this dataset. | 本数据集内嵌的申报记录。 |  |
| `fund_units` | `FundUnit[]` | — | Inlined FundUnit records in this dataset. | 本数据集内嵌的基金份额记录。 |  |
| `funds` | `Fund[]` | — | Inlined Fund records in this dataset. | 本数据集内嵌的基金记录。 |  |
| `futures_contracts` | `FuturesContract[]` | — | Inlined FuturesContract records in this dataset. | 本数据集内嵌的期货合约记录。 |  |
| `identifier_schemes` | `IdentifierScheme[]` | — | Inlined IdentifierScheme records in this dataset. | 本数据集内嵌的标识符体系记录。 |  |
| `identifiers` | `Identifier[]` | — | Inlined Identifier records in this dataset. | 本数据集内嵌的标识符记录。 |  |
| `index_memberships` | `IndexMembership[]` | — | Inlined IndexMembership records in this dataset. | 本数据集内嵌的指数成分记录。 |  |
| `indexes` | `Index[]` | — | Inlined Index records in this dataset. | 本数据集内嵌的指数记录。 |  |
| `instruments` | `Instrument[]` | — | Inlined Instrument records in this dataset. | 本数据集内嵌的金融工具记录。 |  |
| `judgments` | `Judgment[]` | — | Inlined Judgment records in this dataset. | 本数据集内嵌的判断记录。 |  |
| `legal_entities` | `LegalEntity[]` | — | Inlined LegalEntity records in this dataset. | 本数据集内嵌的法人记录。 |  |
| `licences` | `Licence[]` | — | Inlined Licence records in this dataset. | 本数据集内嵌的许可记录。 |  |
| `listings` | `Listing[]` | — | Inlined Listing records in this dataset. | 本数据集内嵌的上市记录。 |  |
| `methodologies` | `Methodology[]` | — | Inlined Methodology records in this dataset. | 本数据集内嵌的判断方法记录。 |  |
| `nav_records` | `NavRecord[]` | — | Inlined NavRecord records in this dataset. | 本数据集内嵌的净值记录记录。 |  |
| `observations` | `Observation[]` | — | Inlined Observation records in this dataset. | 本数据集内嵌的观测值记录。 |  |
| `option_contracts` | `OptionContract[]` | — | Inlined OptionContract records in this dataset. | 本数据集内嵌的期权合约记录。 |  |
| `portfolios` | `Portfolio[]` | — | Inlined Portfolio records in this dataset. | 本数据集内嵌的组合记录。 |  |
| `positions` | `Position[]` | — | Inlined Position records in this dataset. | 本数据集内嵌的持仓记录。 |  |
| `prices` | `Price[]` | — | Inlined Price records in this dataset. | 本数据集内嵌的价格记录。 |  |
| `publishers` | `Publisher[]` | — | Inlined Publisher records in this dataset. | 本数据集内嵌的发布机构记录。 |  |
| `reconciliation_items` | `ReconciliationItem[]` | — | Inlined ReconciliationItem records in this dataset. | 本数据集内嵌的对账差异记录。 |  |
| `reported_facts` | `ReportedFact[]` | — | Inlined ReportedFact records in this dataset. | 本数据集内嵌的披露事实记录。 |  |
| `research_reports` | `ResearchReport[]` | — | Inlined ResearchReport records in this dataset. | 本数据集内嵌的研报记录。 |  |
| `series` | `Series[]` | — | Inlined Series records in this dataset. | 本数据集内嵌的指标序列记录。 |  |
| `sources` | `Source[]` | — | Inlined Source records in this dataset. | 本数据集内嵌的数据来源记录。 |  |
| `subject_refs` | `SubjectRef[]` | — | Inlined SubjectRef records in this dataset. | 本数据集内嵌的主体引用记录。 |  |
| `topics` | `Topic[]` | — | Inlined Topic records in this dataset. | 本数据集内嵌的专题记录。 |  |
| `trades` | `Trade[]` | — | Inlined Trade records in this dataset. | 本数据集内嵌的成交记录。 |  |
| `trading_calendars` | `TradingCalendar[]` | — | Inlined TradingCalendar records in this dataset. | 本数据集内嵌的交易日历记录。 |  |
| `units` | `Unit[]` | — | Inlined Unit records in this dataset. | 本数据集内嵌的计量单位记录。 |  |

## HasProvenance

Provenance and availability metadata for a record.

记录的溯源与可得时间元数据。

`extension_reason` — Uses W3C PROV-O as a reference for source and evidence links.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |

## HasValidity

A half-open effective date interval.

左闭右开的有效日期区间。

`extension_reason` — Uses ISO 8601 dates to record application-level effective intervals.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `valid_from` | `string` | — | First effective date, inclusive. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期起日，包含该日。 |  |
| `valid_to` | `string` | — | First ineffective date, exclusive, or absent for an open end. ISO 8601 date string. / ISO 8601 日期字符串。 | 有效期止日，不包含该日，留空表示未截止。 |  |

## Measurement

A versioned measurement of a typed subject over a period.

针对某类主体及期间的一条可修订度量。

Mixins / 混入 `HasProvenance`

`extension_reason` — Uses SDMX observation conventions and XBRL fact contexts to unify heterogeneous measurements.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `measure` | `string` | — | Code identifying the measure applied to the subject. | 作用于主体的度量编码。 |  |
| `period_end` | `string` | — | End date of a duration or reference date of an instant measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的结束日期或时点型度量的基准日期。 |  |
| `period_start` | `string` | — | Start date of a duration measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的起始日期。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `revision` | `number` | — | Revision number within the subject, measure and period. | 同一主体、度量及期间内的修订序号。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |
| `subject_id` | `string` | — | Identifier of the measured subject in its type. | 被度量主体在其类型中的标识。 |  |
| `subject_type` | `SubjectType` | — | Object type of the measured subject. | 被度量主体的对象类型。 |  |
| `unit` | `string` | — | Unit of the numeric value. Identifier of Unit. / 引用 Unit 的标识符。 | 数值的计量单位。 |  |
| `value` | `string` | — | Numeric value of the measurement. Decimal string preserves precision. / 以十进制字符串保留精度。 | 度量的数值。 |  |
| `value_text` | `string` | — | Textual value when the observation is not numeric. | 非数值观测的文本值。 |  |

## SubjectRef

Embedded pair identifying the type and identifier of a subject.

由对象类型和对象标识组成的内嵌主体引用。

`extension_reason` — Uses RFC 9562 UUIDs for application identifiers and a local closed list of subject types.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `subject_id` | `string` | ✓ | Identifier of the subject in its type, using an internal UUID or a declared code key. | 主体在对应类型中的标识，使用内部 UUID 或该类型声明的编码键。 |  |
| `subject_type` | `SubjectType` | ✓ | Object type of the subject. | 主体的对象类型。 |  |
