# macro

## EconomicIndicator

The definition of an economic indicator independent of any particular series.

独立于具体序列的经济指标定义。

FIBO / OMG / LCC — `close` [fibo-ind-ei-ei:EconomicIndicator](https://spec.edmcouncil.org/fibo/ontology/IND/EconomicIndicators/EconomicIndicators/EconomicIndicator)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `category` | `IndicatorCategory` | — | Economic domain to which the indicator belongs. | 指标归属的经济领域。 |  |
| `code` | `string` | ✓ | Local code identifying the indicator definition. | 标识经济指标定义的本地编码。 |  |
| `definition` | `string` | — | Text defining the meaning and scope. | 阐明含义及范围的定义文本。 |  |
| `name_en` | `string` | — | English name of the object. | 对象的英文名称。 |  |
| `name_zh` | `string` | — | Chinese name of the object. | 对象的中文名称。 |  |

## Observation

One vintage of a period value in a statistical series.

统计序列某一期间数值的一个发布版本。

Extends / 继承 `Measurement`

`extension_reason` — Uses the SDMX observation model and release vintages to preserve revisions.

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
| `series` | `string` | ✓ | Statistical series containing this observation. Identifier of Series. / 引用 Series 的标识符。 | 包含该观测值的统计序列。 |  |
| `source` | `string` | — | Origin of the record. Identifier of Source. / 引用 Source 的标识符。 | 记录的数据来源。 |  |
| `subject_id` | `string` | — | Identifier of the measured subject in its type. | 被度量主体在其类型中的标识。 |  |
| `subject_type` | `SubjectType` | — | Object type of the measured subject. | 被度量主体的对象类型。 |  |
| `unit` | `string` | — | Unit of the numeric value. Identifier of Unit. / 引用 Unit 的标识符。 | 数值的计量单位。 |  |
| `value` | `string` | — | Numeric value of the measurement. Decimal string preserves precision. / 以十进制字符串保留精度。 | 度量的数值。 |  |
| `value_text` | `string` | — | Textual value when the observation is not numeric. | 非数值观测的文本值。 |  |
| `vintage` | `string` | — | Release date identifying this vintage of the observation. ISO 8601 date string. / ISO 8601 日期字符串。 | 标识该观测值发布版本的日期。 |  |

## Publisher

The role of a legal entity that publishes statistical series.

法人发布统计序列时承担的角色。

FIBO / OMG / LCC — `close` [fibo-ind-ei-ei:StatisticalInformationPublisher](https://spec.edmcouncil.org/fibo/ontology/IND/EconomicIndicators/EconomicIndicators/StatisticalInformationPublisher)

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `entity` | `string` | ✓ | Legal entity fulfilling the publisher role. Identifier of LegalEntity. / 引用 LegalEntity 的标识符。 | 担任发布机构角色的法人。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `publisher_kind` | `PublisherKind` | — | Type of organization acting as publisher. | 担任发布机构角色的组织类型。 |  |

## Series

A published statistical series distinguished by indicator, geography, frequency and adjustment.

按指标、地区、频率及季调方式区分的统计发布序列。

`extension_reason` — Uses SDMX data structure dimensions and series keys as the reference for local series identity.

| Property / 属性 | Type / 类型 | Required / 必填 | English | 中文 | Mapping / 映射 |
| --- | --- | --- | --- | --- | --- |
| `country` | `string` | — | Country or area covered by the series. Identifier of Country. / 引用 Country 的标识符。 | 序列覆盖的国家或地区。 |  |
| `frequency` | `SeriesFrequency` | — | Observation frequency of the series. | 序列的观测频率。 |  |
| `id` | `string` | ✓ | Opaque internal UUID of the object. | 对象的不透明内部 UUID。 |  |
| `indicator` | `string` | ✓ | Indicator measured by this series. Identifier of EconomicIndicator. / 引用 EconomicIndicator 的标识符。 | 本序列度量的经济指标。 |  |
| `publisher` | `string` | — | Organization role publishing the series. Identifier of Publisher. / 引用 Publisher 的标识符。 | 发布该序列的机构角色。 |  |
| `seasonal_adjustment` | `SeasonalAdjustment` | — | Seasonality and annualization convention of the series. | 序列采用的季节调整及年率化规则。 |  |
| `source` | `string` | — | Source from which the series is obtained. Identifier of Source. / 引用 Source 的标识符。 | 获取该序列的数据来源。 |  |
| `source_series_code` | `string` | — | Series identifier as issued by the source. | 来源分配的序列标识。 |  |
| `unit` | `string` | — | Default reporting unit of the series. Identifier of Unit. / 引用 Unit 的标识符。 | 序列的默认报告单位。 |  |
