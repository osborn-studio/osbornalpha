# disclosure

## Concept

A canonical financial reporting concept in the local catalogue.

本地目录中的规范财务报告概念。

`extension_reason` — Uses XBRL 2.1 taxonomy concepts for statement, period, balance and data type metadata.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `balance` | `BalanceType` | — | Normal debit or credit balance when applicable. | 适用时的正常借方或贷方余额方向。 |  |
| `code` | `string` | ✓ | Unique code of the canonical reporting concept. | 规范财务报告概念的唯一编码。 |  |
| `data_type` | `ConceptDataType` | — | Expected measurement form of facts for the concept. | 该概念下事实的预期计量形式。 |  |
| `definition` | `string` | — | Text defining the meaning and scope. | 阐明含义及范围的定义文本。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |
| `period_type` | `PeriodType` | — | Whether facts for the concept cover a duration or an instant. | 概念对应的事实采用期间型还是时点型。 |  |
| `statement` | `FinancialStatement` | — | Financial statement or metadata group containing the concept. | 概念所属的财务报表或元数据组。 |  |

## ConceptMapping

A correspondence between a canonical concept and an external taxonomy element or vendor field.

规范概念与外部分类标准元素或供应商字段之间的对应关系。

`extension_reason` — Uses XBRL taxonomy element identifiers and SKOS semantic mapping conventions.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `concept` | `string` | ✓ | Canonical financial concept being mapped. Identifier of Concept. / 引用 Concept 的标识符。 | 被映射的规范财务概念。 |  |
| `element` | `string` | ✓ | Element name or field identifier in the external taxonomy. | 外部分类标准的元素名或字段标识。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `mapping_version` | `string` | — | Version of the correspondence definition. | 对应关系定义的版本。 |  |
| `match` | `MatchLevel` | — | Strength or direction of the semantic correspondence. | 语义对应的程度或上下位方向。 |  |
| `priority` | `number` | — | Ordering of candidate mappings for resolution. | 解析候选映射时的优先次序。 |  |
| `taxonomy` | `DisclosureTaxonomy` | — | Taxonomy or vendor field catalogue of the target element. | 目标元素所属的分类标准或供应商字段目录。 |  |
| `vendor` | `string` | — | Vendor supplying the field, when applicable. Identifier of Source. / 引用 Source 的标识符。 | 适用时提供该字段的供应商。 |  |

## Document

A file associated with a filing or other publication, with page metadata.

关联申报或其他出版物并带页码元数据的文件。

`extension_reason` — Uses XBRL report package concepts and IANA media types for document metadata.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `content_hash` | `string` | — | Digest of the original content bytes. | 原始内容字节的摘要。 |  |
| `filing` | `string` | — | Filing that contains this document. Identifier of Filing. / 引用 Filing 的标识符。 | 包含此文件的申报。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `language` | `string` | — | BCP 47 language tag of the content. | 内容的 BCP 47 语言标签。 |  |
| `media_type` | `string` | — | IANA media type of the content. | 内容的 IANA 媒体类型。 |  |
| `page_count` | `number` | — | Number of pages in a paginated document. | 分页文件的页数。 |  |
| `storage_visibility` | `StorageVisibility` | — | Whether the stored document may be accessed publicly. | 存储文件是否可公开访问。 |  |
| `title` | `string` | — | Title as displayed on the publication. | 出版物上展示的标题。 |  |
| `url` | `string` | — | Resource locator for the document. | 文件的资源定位地址。 |  |

## Filing

A regulatory or market disclosure submission made by a legal entity.

法人向监管机构或市场提交的一次披露申报。

Mixins / 混入 `HasProvenance`

`extension_reason` — Uses XBRL 2.1 and XBRL Report Packages as references for grouping submission contents. This object is the submission record, not the report document.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `accepted_at` | `string` | — | Time at which the submission was accepted. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 申报获接收的时刻。 |  |
| `accession` | `string` | — | Accession reference assigned by the receiving system. | 接收系统分配的申报索引号。 |  |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `filed_at` | `string` | — | Time at which the filing was submitted. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 申报提交时刻。 |  |
| `filer` | `string` | ✓ | Legal entity responsible for the submission. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 负责提交申报的法人。 |  |
| `fiscal_period` | `FiscalPeriod` | — | Fiscal period label within the fiscal year. | 财政年度内的报告期间标记。 |  |
| `fiscal_year` | `number` | — | Fiscal year reported by the filing. | 申报对应的财政年度。 |  |
| `form_type` | `string` | — | Regulatory or market disclosure form designation. | 监管或市场披露的申报表类型。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `period_end` | `string` | — | End date of the reported period. ISO 8601 date string. / ISO 8601 日期字符串。 | 报告期间的截止日期。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |
| `supersedes` | `string` | — | Earlier filing superseded by this submission. Identifier of Filing. / 引用 Filing 的标识符。 | 被本次申报取代的早期申报。 |  |

## ReportedFact

A reported financial fact with filing context and consolidation scope.

带申报上下文及合并范围的财务披露事实。

Extends / 继承 `Measurement`

`extension_reason` — Uses XBRL 2.1 facts, contexts and units to capture source disclosure semantics.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `available_at` | `string` | — | Earliest known availability of this version. First retrieval gives only an upper bound. ISO 8601 date-time string. / ISO 8601 日期时间字符串。 | 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。 |  |
| `available_at_basis` | `AvailabilityBasis` | — | Basis for availability. Omit if unassessed. Leave available_at empty for unknown. | 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。 |  |
| `basis` | `ReportingBasis` | — | Whether the fact reflects the original or restated basis. | 该事实采用原始披露还是重述口径。 |  |
| `concept` | `string` | ✓ | Canonical reporting concept measured by the fact. Identifier of Concept. / 引用 Concept 的标识符。 | 该事实计量的规范财务概念。 |  |
| `consolidation` | `ConsolidationScope` | — | Consolidation scope of the reporting entity. | 报告主体的合并范围。 |  |
| `evidence` | `string` | — | Evidence supporting the record. Identifier of Evidence. / 引用 Evidence 的标识符。 | 支撑记录的证据。 |  |
| `filing` | `string` | — | Filing from which the fact was obtained. Identifier of Filing. / 引用 Filing 的标识符。 | 披露该事实的申报。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `measure` | `string` | — | Code identifying the measure applied to the subject. | 作用于主体的度量编码。 |  |
| `period_end` | `string` | — | End date of a duration or reference date of an instant measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的结束日期或时点型度量的基准日期。 |  |
| `period_start` | `string` | — | Start date of a duration measurement. ISO 8601 date string. / ISO 8601 日期字符串。 | 期间型度量的起始日期。 |  |
| `relayed_by_source` | `string` | — | Source that relayed this version's availability time. Omit for direct retrieval. Identifier of Source. / 引用 Source 的标识符。 | 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。 |  |
| `revision` | `number` | — | Revision number within the subject, measure and period. | 同一主体、度量及期间内的修订序号。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |
| `source_element` | `string` | — | Source taxonomy element from which the fact was extracted. | 提取该事实所用的源分类标准元素。 |  |
| `status` | `ReportedFactStatus` | — | Lifecycle or review state of the fact. | 事实的生命周期或审核状态。 |  |
| `subject_id` | `string` | — | Identifier of the measured subject in its type. | 被度量主体在其类型中的标识。 |  |
| `subject_type` | `SubjectType` | — | Object type of the measured subject. | 被度量主体的对象类型。 |  |
| `unit` | `string` | — | Unit of the numeric value. Identifier of Unit. / 引用 Unit 的标识符。 | 数值的计量单位。 |  |
| `value` | `string` | — | Numeric value of the measurement. Decimal string preserves precision. / 以十进制字符串保留精度。 | 度量的数值。 |  |
| `value_text` | `string` | — | Textual value when the observation is not numeric. | 非数值观测的文本值。 |  |

## Unit

A unit used to interpret a numeric measurement.

解释度量数值所用的计量单位。

`extension_reason` — Uses the XBRL Units Registry and ISO 4217 for currency denominators.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `code` | `string` | ✓ | Unique code of the measurement unit. | 计量单位的唯一编码。 |  |
| `currency` | `string` | — | Currency component for monetary or per-share units. Identifier of Currency. / 引用 Currency 的标识符。 | 货币单位或每股货币单位中的货币成分。 |  |
| `description` | `string` | — | Human-readable explanation of the unit. | 便于阅读的单位说明。 |  |
| `kind` | `UnitKind` | — | Category of measurement unit. | 计量单位类别。 |  |
