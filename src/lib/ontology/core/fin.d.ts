// Generated from the LinkML model. Do not edit.

export type AccountKind = 'cash' | 'custody' | 'futures' | 'margin' | 'swap';

export type AvailabilityBasis = 'accepted' | 'first_seen' | 'published' | 'recorded' | 'unknown';

export type BalanceType = 'credit' | 'debit' | 'none';

export type BrokerKind = 'custodian' | 'executing' | 'internal' | 'prime' | 'qd_channel';

export type CallPut = 'call' | 'put';

export type ConceptDataType = 'monetary' | 'per_share' | 'pure' | 'ratio' | 'shares';

export type ConsolidationScope = 'consolidated' | 'parent_only';

export type CorporateActionType = 'cash_dividend' | 'delisting' | 'merger' | 'name_change' | 'other' | 'reverse_split' | 'rights_issue' | 'spin_off' | 'split' | 'stock_dividend';

export type DisclosureTaxonomy = 'cas' | 'ifrs-full' | 'us-gaap' | 'vendor';

export type DisplayScope = 'authenticated' | 'internal' | 'none' | 'public';

export type ExerciseStyle = 'american' | 'european';

export type FinancialStatement = 'BS' | 'CF' | 'DEI' | 'IS' | 'METRIC';

export type FiscalPeriod = 'FY' | 'H1' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type FundKind = 'closed_end' | 'etf' | 'money_market' | 'open_end';

export type IndexKind = 'bond' | 'commodity' | 'equity' | 'other';

export type IndicatorCategory = 'employment' | 'fiscal' | 'growth' | 'inflation' | 'money_credit' | 'other' | 'rates' | 'sentiment' | 'trade';

export type InstrumentStatus = 'active' | 'cancelled' | 'expired' | 'redeemed';

export type InstrumentType = 'debt' | 'depositary_receipt' | 'equity' | 'fund_unit' | 'future' | 'option' | 'other';

export type LegalEntityRole = 'broker' | 'custodian' | 'exchange_operator' | 'fund_manager' | 'issuer' | 'publisher' | 'research_institution';

export type LegalEntityStatus = 'active' | 'dissolved' | 'merged';

export type LicenceStatus = 'confirmed' | 'denied' | 'restricted' | 'unverified';

export type ListingStatus = 'delisted' | 'listed' | 'suspended';

export type MatchLevel = 'broad' | 'close' | 'exact' | 'narrow' | 'none';

export type MethodologyStatus = 'draft' | 'published' | 'retired';

export type NavStatus = 'estimated' | 'official' | 'revised';

export type PeriodType = 'duration' | 'instant';

export type PortfolioOwnerKind = 'fund' | 'user';

export type PositionSide = 'long' | 'short';

export type PriceAdjustment = 'backward' | 'forward' | 'none';

export type PriceType = 'adjusted_close' | 'close' | 'fx_rate' | 'high' | 'low' | 'nav' | 'open' | 'settlement';

export type PublisherKind = 'association' | 'central_bank' | 'exchange' | 'statistical_agency' | 'vendor';

export type ReconciliationKind = 'cash' | 'holding' | 'nav' | 'trade' | 'valuation';

export type ReconciliationStatus = 'explained' | 'ignored' | 'open' | 'repaired';

export type ReportedFactStatus = 'active' | 'quarantined' | 'superseded';

export type ReportingBasis = 'as_reported' | 'restated';

export type SeasonalAdjustment = 'nsa' | 'sa' | 'saar';

export type SeriesFrequency = 'A' | 'D' | 'M' | 'Q' | 'W';

export type SettlementStatus = 'open' | 'settled_false' | 'settled_true' | 'void';

export type SourceKind = 'derived' | 'primary' | 'vendor';

export type StorageVisibility = 'private' | 'public';

export type SubjectType = 'Classifier' | 'Country' | 'Index' | 'Instrument' | 'LegalEntity' | 'Listing' | 'Series';

export type TopicStatus = 'draft' | 'published' | 'withdrawn';

export type TradeSide = 'buy' | 'cover' | 'sell' | 'short';

export type UnitKind = 'currency' | 'other' | 'per_share' | 'pure' | 'shares';

/**
 * A financial account operated through a broker or custodian.
 * 在经纪商或托管行开立的金融账户。
 */
export interface Account {
  /**
   * Operational type of financial account.
   * 金融账户的运营类别。
   */
  account_kind?: AccountKind;
  /**
   * Base accounting currency used by the account.
   * 账户采用的基准记账货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  base_currency?: string;
  /**
   * Broker or custodian servicing the account.
   * 服务该账户的经纪商或托管行。
   * Identifier of Broker. / 引用 Broker 的标识符。
   */
  broker?: string;
  /**
   * Fund associated with the account, when applicable.
   * 适用时与账户关联的基金。
   * Identifier of Fund. / 引用 Fund 的标识符。
   */
  fund?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
}

/**
 * The role of a legal entity providing execution, prime brokerage or custody services, or acting as an internal channel.
 * 法人提供执行、主经纪、托管服务或充当内部渠道时承担的角色。
 */
export interface Broker {
  /**
   * Service category of the broker or custody role.
   * 经纪或托管角色的服务类别。
   */
  broker_kind?: BrokerKind;
  /**
   * Legal entity providing the brokerage or custody services.
   * 提供经纪或托管服务的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  entity: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
}

/**
 * Time-bounded classification of a legal entity or instrument into a category.
 * 法人或工具对某分类项的时态归属。
 */
export interface ClassificationMembership {
  /**
   * Category assigned to the member.
   * 被赋予成员的分类项。
   * Identifier of Classifier. / 引用 Classifier 的标识符。
   */
  classifier: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Identifier of the classified object.
   * 被分类对象的标识。
   */
  member_id?: string;
  /**
   * Object type of the classified legal entity or instrument.
   * 成员对象类型，适用于法人或金融工具。
   */
  member_type?: SubjectType;
  /**
   * Source of the classification assignment.
   * 分类归属关系的来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * First effective date, inclusive.
   * 有效期起日，包含该日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_from?: string;
  /**
   * First ineffective date, exclusive, or absent for an open end.
   * 有效期止日，不包含该日，留空表示未截止。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_to?: string;
}

/**
 * A versioned industry classification taxonomy.
 * 有版本的行业分类体系。
 */
export interface ClassificationScheme {
  /**
   * Unique code of the classification scheme version.
   * 分类体系版本的唯一编码。
   */
  code: string;
  /**
   * Number of hierarchical levels in the scheme.
   * 体系中的层级数。
   */
  levels?: number;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Legal entity publishing the taxonomy.
   * 发布该分类体系的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  publisher?: string;
  /**
   * Published version of the scheme.
   * 体系的发布版本。
   */
  version?: string;
}

/**
 * An industry classification category at a level in a scheme.
 * 行业分类体系内特定层级的分类项。
 */
export interface Classifier {
  /**
   * Category code within the scheme.
   * 分类项在所属体系内的编码。
   */
  code: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Depth of the category in the classification hierarchy.
   * 分类项在体系中的层级深度。
   */
  level?: number;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Immediate parent category in the scheme.
   * 体系中的直接上级分类项。
   * Identifier of Classifier. / 引用 Classifier 的标识符。
   */
  parent?: string;
  /**
   * Classification scheme containing the category.
   * 包含该分类项的分类体系。
   * Identifier of ClassificationScheme. / 引用 ClassificationScheme 的标识符。
   */
  scheme: string;
}

/**
 * A canonical financial reporting concept in the local catalogue.
 * 本地目录中的规范财务报告概念。
 */
export interface Concept {
  /**
   * Normal debit or credit balance when applicable.
   * 适用时的正常借方或贷方余额方向。
   */
  balance?: BalanceType;
  /**
   * Unique code of the canonical reporting concept.
   * 规范财务报告概念的唯一编码。
   */
  code: string;
  /**
   * Expected measurement form of facts for the concept.
   * 该概念下事实的预期计量形式。
   */
  data_type?: ConceptDataType;
  /**
   * Text defining the meaning and scope.
   * 阐明含义及范围的定义文本。
   */
  definition?: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Whether facts for the concept cover a duration or an instant.
   * 概念对应的事实采用期间型还是时点型。
   */
  period_type?: PeriodType;
  /**
   * Financial statement or metadata group containing the concept.
   * 概念所属的财务报表或元数据组。
   */
  statement?: FinancialStatement;
}

/**
 * A correspondence between a canonical concept and an external taxonomy element or vendor field.
 * 规范概念与外部分类标准元素或供应商字段之间的对应关系。
 */
export interface ConceptMapping {
  /**
   * Canonical financial concept being mapped.
   * 被映射的规范财务概念。
   * Identifier of Concept. / 引用 Concept 的标识符。
   */
  concept: string;
  /**
   * Element name or field identifier in the external taxonomy.
   * 外部分类标准的元素名或字段标识。
   */
  element: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Version of the correspondence definition.
   * 对应关系定义的版本。
   */
  mapping_version?: string;
  /**
   * Strength or direction of the semantic correspondence.
   * 语义对应的程度或上下位方向。
   */
  match?: MatchLevel;
  /**
   * Ordering of candidate mappings for resolution.
   * 解析候选映射时的优先次序。
   */
  priority?: number;
  /**
   * Taxonomy or vendor field catalogue of the target element.
   * 目标元素所属的分类标准或供应商字段目录。
   */
  taxonomy?: DisclosureTaxonomy;
  /**
   * Vendor supplying the field, when applicable.
   * 适用时提供该字段的供应商。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  vendor?: string;
}

/**
 * An issuer or instrument event affecting listed instruments or their holders.
 * 影响上市工具或其持有人的发行人或工具事件。
 */
export interface CorporateAction {
  /**
   * Category of corporate action.
   * 公司行动类别。
   */
  action_type?: CorporateActionType;
  /**
   * Date on which the action was announced.
   * 公司行动公布日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  announce_date?: string;
  /**
   * Earliest known availability of this version. First retrieval gives only an upper bound.
   * 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Basis for availability. Omit if unassessed. Leave available_at empty for unknown.
   * 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。
   */
  available_at_basis?: AvailabilityBasis;
  /**
   * Cash amount specified by the action.
   * 公司行动规定的现金金额。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  cash_amount?: string;
  /**
   * Currency of the cash amount.
   * 现金金额所用货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Evidence supporting the record.
   * 支撑记录的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Date from which trading no longer carries the entitlement.
   * 交易不再附带该权益的起始日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  ex_date?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Instrument affected by the corporate action.
   * 受公司行动影响的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument: string;
  /**
   * Date on which the payment or distribution is due.
   * 应支付或分派的日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  pay_date?: string;
  /**
   * Action ratio applicable to the affected units.
   * 适用于受影响单位的行动比例。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  ratio?: string;
  /**
   * Date on which entitlement holders are determined.
   * 确定权益持有人的登记日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  record_date?: string;
  /**
   * Source that relayed this version's availability time. Omit for direct retrieval.
   * 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  relayed_by_source?: string;
  /**
   * Origin of the record.
   * 记录的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
}

/**
 * A country or area represented by its ISO 3166-1 assignment.
 * 以 ISO 3166-1 代码表示的国家或地区。
 */
export interface Country {
  /**
   * ISO 3166-1 alpha-3 country or area code.
   * ISO 3166-1 三位字母国家或地区代码。
   */
  alpha3?: string;
  /**
   * ISO 3166-1 alpha-2 country or area code.
   * ISO 3166-1 两位字母国家或地区代码。
   */
  code: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
}

/**
 * A currency represented by its ISO 4217 designation.
 * 以 ISO 4217 代码表示的货币。
 */
export interface Currency {
  /**
   * ISO 4217 alphabetic currency code.
   * ISO 4217 字母货币代码。
   */
  code: string;
  /**
   * Number of decimal places used for the ISO 4217 minor unit.
   * ISO 4217 辅币单位对应的小数位数。
   */
  minor_unit?: number;
  /**
   * Human-readable display name.
   * 用于展示的可读名称。
   */
  name?: string;
}

/**
 * Top-level container for exchanging concrete ontology instances in one document.
 * 在同一文档中交换具体本体实例的顶层容器。
 */
export interface Dataset {
  /**
   * Inlined Account records in this dataset.
   * 本数据集内嵌的账户记录。
   */
  accounts?: Account[];
  /**
   * Inlined Broker records in this dataset.
   * 本数据集内嵌的经纪商记录。
   */
  brokers?: Broker[];
  /**
   * Inlined ClassificationMembership records in this dataset.
   * 本数据集内嵌的分类归属记录。
   */
  classification_memberships?: ClassificationMembership[];
  /**
   * Inlined ClassificationScheme records in this dataset.
   * 本数据集内嵌的分类体系记录。
   */
  classification_schemes?: ClassificationScheme[];
  /**
   * Inlined Classifier records in this dataset.
   * 本数据集内嵌的分类项记录。
   */
  classifiers?: Classifier[];
  /**
   * Inlined ConceptMapping records in this dataset.
   * 本数据集内嵌的财务概念映射记录。
   */
  concept_mappings?: ConceptMapping[];
  /**
   * Inlined Concept records in this dataset.
   * 本数据集内嵌的财务概念记录。
   */
  concepts?: Concept[];
  /**
   * Inlined CorporateAction records in this dataset.
   * 本数据集内嵌的公司行为记录。
   */
  corporate_actions?: CorporateAction[];
  /**
   * Inlined Country records in this dataset.
   * 本数据集内嵌的国家或地区记录。
   */
  countries?: Country[];
  /**
   * Inlined Currency records in this dataset.
   * 本数据集内嵌的货币记录。
   */
  currencies?: Currency[];
  /**
   * Inlined DebtInstrument records in this dataset.
   * 本数据集内嵌的债务工具记录。
   */
  debt_instruments?: DebtInstrument[];
  /**
   * Inlined Document records in this dataset.
   * 本数据集内嵌的文件记录。
   */
  documents?: Document[];
  /**
   * Inlined EconomicIndicator records in this dataset.
   * 本数据集内嵌的经济指标记录。
   */
  economic_indicators?: EconomicIndicator[];
  /**
   * Inlined EquityInstrument records in this dataset.
   * 本数据集内嵌的股票工具记录。
   */
  equity_instruments?: EquityInstrument[];
  /**
   * Inlined Evidence records in this dataset.
   * 本数据集内嵌的证据记录。
   */
  evidence?: Evidence[];
  /**
   * Inlined Exchange records in this dataset.
   * 本数据集内嵌的交易场所记录。
   */
  exchanges?: Exchange[];
  /**
   * Inlined Filing records in this dataset.
   * 本数据集内嵌的申报记录。
   */
  filings?: Filing[];
  /**
   * Inlined FundUnit records in this dataset.
   * 本数据集内嵌的基金份额记录。
   */
  fund_units?: FundUnit[];
  /**
   * Inlined Fund records in this dataset.
   * 本数据集内嵌的基金记录。
   */
  funds?: Fund[];
  /**
   * Inlined FuturesContract records in this dataset.
   * 本数据集内嵌的期货合约记录。
   */
  futures_contracts?: FuturesContract[];
  /**
   * Inlined IdentifierScheme records in this dataset.
   * 本数据集内嵌的标识符体系记录。
   */
  identifier_schemes?: IdentifierScheme[];
  /**
   * Inlined Identifier records in this dataset.
   * 本数据集内嵌的标识符记录。
   */
  identifiers?: Identifier[];
  /**
   * Inlined IndexMembership records in this dataset.
   * 本数据集内嵌的指数成分记录。
   */
  index_memberships?: IndexMembership[];
  /**
   * Inlined Index records in this dataset.
   * 本数据集内嵌的指数记录。
   */
  indexes?: Index[];
  /**
   * Inlined Instrument records in this dataset.
   * 本数据集内嵌的金融工具记录。
   */
  instruments?: Instrument[];
  /**
   * Inlined Judgment records in this dataset.
   * 本数据集内嵌的判断记录。
   */
  judgments?: Judgment[];
  /**
   * Inlined LegalEntity records in this dataset.
   * 本数据集内嵌的法人记录。
   */
  legal_entities?: LegalEntity[];
  /**
   * Inlined Licence records in this dataset.
   * 本数据集内嵌的许可记录。
   */
  licences?: Licence[];
  /**
   * Inlined Listing records in this dataset.
   * 本数据集内嵌的上市记录。
   */
  listings?: Listing[];
  /**
   * Inlined Methodology records in this dataset.
   * 本数据集内嵌的判断方法记录。
   */
  methodologies?: Methodology[];
  /**
   * Inlined NavRecord records in this dataset.
   * 本数据集内嵌的净值记录记录。
   */
  nav_records?: NavRecord[];
  /**
   * Inlined Observation records in this dataset.
   * 本数据集内嵌的观测值记录。
   */
  observations?: Observation[];
  /**
   * Inlined OptionContract records in this dataset.
   * 本数据集内嵌的期权合约记录。
   */
  option_contracts?: OptionContract[];
  /**
   * Inlined Portfolio records in this dataset.
   * 本数据集内嵌的组合记录。
   */
  portfolios?: Portfolio[];
  /**
   * Inlined Position records in this dataset.
   * 本数据集内嵌的持仓记录。
   */
  positions?: Position[];
  /**
   * Inlined Price records in this dataset.
   * 本数据集内嵌的价格记录。
   */
  prices?: Price[];
  /**
   * Inlined Publisher records in this dataset.
   * 本数据集内嵌的发布机构记录。
   */
  publishers?: Publisher[];
  /**
   * Inlined ReconciliationItem records in this dataset.
   * 本数据集内嵌的对账差异记录。
   */
  reconciliation_items?: ReconciliationItem[];
  /**
   * Inlined ReportedFact records in this dataset.
   * 本数据集内嵌的披露事实记录。
   */
  reported_facts?: ReportedFact[];
  /**
   * Inlined ResearchReport records in this dataset.
   * 本数据集内嵌的研报记录。
   */
  research_reports?: ResearchReport[];
  /**
   * Inlined Series records in this dataset.
   * 本数据集内嵌的指标序列记录。
   */
  series?: Series[];
  /**
   * Inlined Source records in this dataset.
   * 本数据集内嵌的数据来源记录。
   */
  sources?: Source[];
  /**
   * Inlined SubjectRef records in this dataset.
   * 本数据集内嵌的主体引用记录。
   */
  subject_refs?: SubjectRef[];
  /**
   * Inlined Topic records in this dataset.
   * 本数据集内嵌的专题记录。
   */
  topics?: Topic[];
  /**
   * Inlined Trade records in this dataset.
   * 本数据集内嵌的成交记录。
   */
  trades?: Trade[];
  /**
   * Inlined TradingCalendar records in this dataset.
   * 本数据集内嵌的交易日历记录。
   */
  trading_calendars?: TradingCalendar[];
  /**
   * Inlined Unit records in this dataset.
   * 本数据集内嵌的计量单位记录。
   */
  units?: Unit[];
}

/**
 * An instrument representing a debt obligation.
 * 代表债务义务的金融工具。
 */
export interface DebtInstrument extends Instrument {
  /**
   * Stated interest rate expressed as a fraction.
   * 以小数比例表示的票面利率。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  coupon_rate?: string;
  /**
   * Contractual maturity date of the debt.
   * 债务的约定到期日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  maturity_date?: string;
}

/**
 * A file associated with a filing or other publication, with page metadata.
 * 关联申报或其他出版物并带页码元数据的文件。
 */
export interface Document {
  /**
   * Digest of the original content bytes.
   * 原始内容字节的摘要。
   */
  content_hash?: string;
  /**
   * Filing that contains this document.
   * 包含此文件的申报。
   * Identifier of Filing. / 引用 Filing 的标识符。
   */
  filing?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * BCP 47 language tag of the content.
   * 内容的 BCP 47 语言标签。
   */
  language?: string;
  /**
   * IANA media type of the content.
   * 内容的 IANA 媒体类型。
   */
  media_type?: string;
  /**
   * Number of pages in a paginated document.
   * 分页文件的页数。
   */
  page_count?: number;
  /**
   * Whether the stored document may be accessed publicly.
   * 存储文件是否可公开访问。
   */
  storage_visibility?: StorageVisibility;
  /**
   * Title as displayed on the publication.
   * 出版物上展示的标题。
   */
  title?: string;
  /**
   * Resource locator for the document.
   * 文件的资源定位地址。
   */
  url?: string;
}

/**
 * The definition of an economic indicator independent of any particular series.
 * 独立于具体序列的经济指标定义。
 */
export interface EconomicIndicator {
  /**
   * Economic domain to which the indicator belongs.
   * 指标归属的经济领域。
   */
  category?: IndicatorCategory;
  /**
   * Local code identifying the indicator definition.
   * 标识经济指标定义的本地编码。
   */
  code: string;
  /**
   * Text defining the meaning and scope.
   * 阐明含义及范围的定义文本。
   */
  definition?: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
}

/**
 * An instrument representing an ownership interest.
 * 代表所有权权益的金融工具。
 */
export interface EquityInstrument extends Instrument {
}

/**
 * A retrieved artifact and its source, location and integrity metadata.
 * 一次取数取得的原始材料及来源、定位和完整性元数据。
 */
export interface Evidence {
  /**
   * Version of the adapter used to retrieve the evidence.
   * 取回证据所用适配器的版本。
   */
  adapter_version?: string;
  /**
   * Digest of the retrieved content bytes.
   * 所取原始内容字节的摘要。
   */
  content_hash: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Location within the retrieved content, such as a page or row.
   * 在取回内容中的定位，如页或行。
   */
  locator?: string;
  /**
   * IANA media type of the content.
   * 内容的 IANA 媒体类型。
   */
  media_type?: string;
  /**
   * Time at which the source content was retrieved.
   * 取回源内容的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  retrieved_at: string;
  /**
   * Source from which the artifact was retrieved.
   * 取得该材料的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source: string;
  /**
   * Reference for locating the stored evidence artifact.
   * 用于定位已存证据材料的引用。
   */
  storage_ref?: string;
}

/**
 * A trading venue identified externally by its market identifier code.
 * 使用市场识别码作为外部标识的交易场所。
 */
export interface Exchange {
  /**
   * Country in which the venue operates.
   * 场所运营所在的国家。
   * Identifier of Country. / 引用 Country 的标识符。
   */
  country?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * ISO 10383 market identifier code of the venue or segment.
   * 场所或分段的 ISO 10383 市场识别码。
   */
  mic: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * ISO 10383 code of the associated operating market.
   * 关联运营市场的 ISO 10383 代码。
   */
  operating_mic?: string;
  /**
   * Legal entity operating the venue.
   * 运营该场所的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  operator?: string;
  /**
   * IANA time zone used by the venue.
   * 场所使用的 IANA 时区。
   */
  timezone?: string;
}

/**
 * A regulatory or market disclosure submission made by a legal entity.
 * 法人向监管机构或市场提交的一次披露申报。
 */
export interface Filing {
  /**
   * Time at which the submission was accepted.
   * 申报获接收的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  accepted_at?: string;
  /**
   * Accession reference assigned by the receiving system.
   * 接收系统分配的申报索引号。
   */
  accession?: string;
  /**
   * Earliest known availability of this version. First retrieval gives only an upper bound.
   * 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Basis for availability. Omit if unassessed. Leave available_at empty for unknown.
   * 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。
   */
  available_at_basis?: AvailabilityBasis;
  /**
   * Evidence supporting the record.
   * 支撑记录的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Time at which the filing was submitted.
   * 申报提交时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  filed_at?: string;
  /**
   * Legal entity responsible for the submission.
   * 负责提交申报的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  filer: string;
  /**
   * Fiscal period label within the fiscal year.
   * 财政年度内的报告期间标记。
   */
  fiscal_period?: FiscalPeriod;
  /**
   * Fiscal year reported by the filing.
   * 申报对应的财政年度。
   */
  fiscal_year?: number;
  /**
   * Regulatory or market disclosure form designation.
   * 监管或市场披露的申报表类型。
   */
  form_type?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * End date of the reported period.
   * 报告期间的截止日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  period_end?: string;
  /**
   * Source that relayed this version's availability time. Omit for direct retrieval.
   * 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  relayed_by_source?: string;
  /**
   * Origin of the record.
   * 记录的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * Earlier filing superseded by this submission.
   * 被本次申报取代的早期申报。
   * Identifier of Filing. / 引用 Filing 的标识符。
   */
  supersedes?: string;
}

/**
 * An investment fund or product that may issue multiple share classes.
 * 可发行多个份额类别的投资基金或产品。
 */
export interface Fund {
  /**
   * Base reporting currency of the fund.
   * 基金的基准报告货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  base_currency?: string;
  /**
   * Operational code of the fund or product, not its primary key.
   * 基金或产品的运营代码，不作主键。
   */
  code?: string;
  /**
   * Provider-defined type of fund or investment product.
   * 提供方定义的基金或投资产品类型。
   */
  fund_type?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Date on which the fund or product commenced operations.
   * 基金或产品开始运作的日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  inception_date?: string;
  /**
   * Legal entity responsible for managing the fund.
   * 负责管理基金的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  manager?: string;
  /**
   * Human-readable display name.
   * 用于展示的可读名称。
   */
  name?: string;
  /**
   * Share or unit classes offered by the fund.
   * 基金提供的股份或份额类别。
   */
  share_classes?: string[];
}

/**
 * An instrument representing a unit or share in an investment fund.
 * 代表投资基金单位或份额的金融工具。
 */
export interface FundUnit extends Instrument {
  /**
   * Investment fund category of the unit.
   * 份额所属的投资基金类别。
   */
  fund_kind?: FundKind;
}

/**
 * A standardized futures contract on an identified underlying subject.
 * 基于明确标的主体的标准化期货合约。
 */
export interface FuturesContract extends Instrument {
  /**
   * Product-level root distinguishing a family of futures contracts.
   * 区分期货合约系列的品种根代码。
   */
  contract_root?: string;
  /**
   * Contract expiry date.
   * 合约到期日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  expiry?: string;
  /**
   * Underlying units represented by one contract.
   * 每份合约代表的标的单位数。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  multiplier?: string;
  /**
   * Typed underlying subject, such as an instrument or an index.
   * 带类型的标的主体，如工具或指数。
   */
  underlying?: SubjectRef;
}

/**
 * Provenance and availability metadata for a record.
 * 记录的溯源与可得时间元数据。
 */
export interface HasProvenance {
  /**
   * Earliest known availability of this version. First retrieval gives only an upper bound.
   * 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Basis for availability. Omit if unassessed. Leave available_at empty for unknown.
   * 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。
   */
  available_at_basis?: AvailabilityBasis;
  /**
   * Evidence supporting the record.
   * 支撑记录的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Source that relayed this version's availability time. Omit for direct retrieval.
   * 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  relayed_by_source?: string;
  /**
   * Origin of the record.
   * 记录的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
}

/**
 * A half-open effective date interval.
 * 左闭右开的有效日期区间。
 */
export interface HasValidity {
  /**
   * First effective date, inclusive.
   * 有效期起日，包含该日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_from?: string;
  /**
   * First ineffective date, exclusive, or absent for an open end.
   * 有效期止日，不包含该日，留空表示未截止。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_to?: string;
}

/**
 * An external identifier assigned to a typed target under a scheme.
 * 某体系在特定有效期间内分配给带类型目标的外部标识符。
 */
export interface Identifier {
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Whether this assignment is preferred within its scheme and interval.
   * 该分配在本体系及有效期间内是否优先。
   */
  is_primary?: boolean;
  /**
   * Scheme governing issuance of the identifier.
   * 分配该标识符的体系。
   * Identifier of IdentifierScheme. / 引用 IdentifierScheme 的标识符。
   */
  scheme: string;
  /**
   * Source that attests to the identifier assignment.
   * 证明标识符分配关系的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * Identifier of the target in its object type.
   * 目标在其对象类型中的标识。
   */
  target_id: string;
  /**
   * Object type identified by the external code.
   * 外部代码标识的对象类型。
   */
  target_type: SubjectType;
  /**
   * First effective date, inclusive.
   * 有效期起日，包含该日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_from?: string;
  /**
   * First ineffective date, exclusive, or absent for an open end.
   * 有效期止日，不包含该日，留空表示未截止。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_to?: string;
  /**
   * Identifier value as issued by its scheme.
   * 标识符体系实际分配的取值。
   */
  value: string;
}

/**
 * A scheme governing how identifiers are issued and interpreted.
 * 规定标识符如何分配和解释的体系。
 */
export interface IdentifierScheme {
  /**
   * Subject types eligible to receive identifiers under the scheme.
   * 本体系可标识的主体类型。
   */
  applies_to?: SubjectType[];
  /**
   * Unique code of the identifier scheme.
   * 标识符体系的唯一编码。
   */
  code: string;
  /**
   * Whether the identifier scheme is publicly available.
   * 该标识符体系是否公开可用。
   */
  is_public?: boolean;
  /**
   * Organization responsible for administering the scheme.
   * 负责管理该体系的机构。
   */
  issuing_body?: string;
  /**
   * Human-readable display name.
   * 用于展示的可读名称。
   */
  name?: string;
  /**
   * Regular expression describing the expected identifier format.
   * 描述标识符格式的正则表达式。
   */
  pattern?: string;
}

/**
 * A calculated market index for a defined universe or basket.
 * 衡量特定范围或篮子市场表现的计算指数。
 */
export interface Index {
  /**
   * Reporting or calculation currency of the index.
   * 指数的报告或计算货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Asset or market category measured by the index.
   * 指数衡量的资产或市场类别。
   */
  index_kind?: IndexKind;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Legal entity administering the index.
   * 管理该指数的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  provider?: string;
}

/**
 * Time-bounded membership and optional weight of an instrument in an index.
 * 金融工具在指数中的时态成分关系及可选权重。
 */
export interface IndexMembership {
  /**
   * Earliest time at which this membership and weight became available.
   * 该成分关系及权重最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Evidence supporting the constituent assignment and weight.
   * 支撑成分归属及权重的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Index in which the instrument is included.
   * 包含该工具的指数。
   * Identifier of Index. / 引用 Index 的标识符。
   */
  index: string;
  /**
   * Financial instrument included in the index.
   * 纳入指数的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument: string;
  /**
   * Source of the constituent assignment and weight.
   * 成分归属及权重的来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * First effective date, inclusive.
   * 有效期起日，包含该日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_from?: string;
  /**
   * First ineffective date, exclusive, or absent for an open end.
   * 有效期止日，不包含该日，留空表示未截止。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_to?: string;
  /**
   * Constituent weight expressed as a fraction.
   * 以小数比例表示的成分权重。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  weight?: string;
}

/**
 * A financial instrument independent of the venues at which it trades.
 * 不依赖于交易场所定义的金融工具。
 */
export interface Instrument {
  /**
   * Classification of Financial Instruments code under ISO 10962.
   * ISO 10962 金融工具分类编码。
   */
  cfi_code?: string;
  /**
   * Denomination currency of the instrument.
   * 工具的计价货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Kind of financial instrument.
   * 金融工具类别。
   */
  instrument_type?: InstrumentType;
  /**
   * Issuing legal entity when applicable.
   * 适用时的发行法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  issuer?: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Share or unit class designation.
   * 股份或份额类别标记。
   */
  share_class?: string;
  /**
   * Current lifecycle status of the instrument.
   * 金融工具当前的存续状态。
   */
  status?: InstrumentStatus;
}

/**
 * A research claim with a versioned method, evidence inputs and a testable outcome.
 * 带版本化方法、证据输入和可检验结果的研究判断。
 */
export interface Judgment {
  /**
   * Information cutoff time of the research judgment.
   * 研究判断所用信息的截止时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  as_of?: string;
  /**
   * Condition under which the claim would be disproved.
   * 可以证伪该判断的条件。
   */
  falsifiable_condition?: string;
  /**
   * End date of the claim evaluation horizon.
   * 判断检验期间的结束日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  horizon_end?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Digest of the versioned inputs used by the judgment.
   * 判断所用版本化输入快照的摘要。
   */
  input_snapshot_hash?: string;
  /**
   * Versioned method used to reach the claim.
   * 得出判断时所用的方法版本。
   * Identifier of Methodology. / 引用 Methodology 的标识符。
   */
  methodology: string;
  /**
   * Time at which the evaluation outcome was recorded.
   * 记录检验结论的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  settled_at?: string;
  /**
   * Outcome or current state of claim evaluation.
   * 判断检验的结果或当前状态。
   */
  settlement_status?: SettlementStatus;
  /**
   * Text stating the research claim.
   * 陈述研究判断的文本。
   */
  statement?: string;
  /**
   * Typed subject of the research claim.
   * 研究判断所针对的带类型主体。
   */
  subject: SubjectRef;
  /**
   * Text representation of the judgment result.
   * 判断结果的文本表示。
   */
  value_text?: string;
}

/**
 * A legally recognized entity acting in one or more financial roles.
 * 可担任一种或多种金融角色的法定实体。
 */
export interface LegalEntity {
  /**
   * Country of legal registration or establishment.
   * 法定注册地或设立地所在国家。
   * Identifier of Country. / 引用 Country 的标识符。
   */
  country?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Legal form under the applicable jurisdiction.
   * 适用法域下的组织法律形式。
   */
  legal_form?: string;
  /**
   * Surviving legal entity after a merger.
   * 合并后存续的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  merged_into?: string;
  /**
   * English name of the object.
   * 对象的英文名称。
   */
  name_en?: string;
  /**
   * Chinese name of the object.
   * 对象的中文名称。
   */
  name_zh?: string;
  /**
   * Financial roles performed by the legal entity.
   * 该法人承担的金融角色。
   */
  roles?: LegalEntityRole[];
  /**
   * Current lifecycle status of the legal entity.
   * 法人当前的存续状态。
   */
  status?: LegalEntityStatus;
}

/**
 * The licence and display terms for a dataset from a particular source.
 * 某来源特定数据集的许可与展示条件。
 */
export interface Licence {
  /**
   * Time at which the applicable terms were confirmed.
   * 适用条款的确认时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  confirmed_at?: string;
  /**
   * Dataset designation covered by the licence.
   * 许可所覆盖的数据集标记。
   */
  dataset: string;
  /**
   * Audience permitted to see dataset content.
   * 允许展示数据集内容的受众范围。
   */
  display_scope?: DisplayScope;
  /**
   * Time at which the licence expires.
   * 许可失效时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  expires_at?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Data source supplying the licensed dataset.
   * 提供被许可数据集的来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source: string;
  /**
   * Current state of the licence assessment.
   * 许可评估的当前状态。
   */
  status?: LicenceStatus;
  /**
   * Reference to the applicable licence terms.
   * 适用许可条款的引用。
   */
  terms_ref?: string;
}

/**
 * The listing of one instrument on a venue, distinguishing trading counters.
 * 一个金融工具在一个场所的一次上市，可区分交易柜台。
 */
export interface Listing {
  /**
   * Market board or segment designation.
   * 交易板块或市场分段的标记。
   */
  board?: string;
  /**
   * Venue at which the instrument is listed.
   * 工具上市的交易场所。
   * Identifier of Exchange. / 引用 Exchange 的标识符。
   */
  exchange: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Financial instrument admitted to trading.
   * 获准交易的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument: string;
  /**
   * Number of units in a standard trading lot.
   * 每个标准交易手的单位数。
   */
  lot_size?: number;
  /**
   * Trading and listing status during the effective interval.
   * 有效期间内的上市交易状态。
   */
  status?: ListingStatus;
  /**
   * Currency in which this counter trades.
   * 该柜台的交易货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  trading_currency?: string;
  /**
   * First effective date, inclusive.
   * 有效期起日，包含该日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_from?: string;
  /**
   * First ineffective date, exclusive, or absent for an open end.
   * 有效期止日，不包含该日，留空表示未截止。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  valid_to?: string;
}

/**
 * A versioned measurement of a typed subject over a period.
 * 针对某类主体及期间的一条可修订度量。
 */
export interface Measurement {
  /**
   * Earliest known availability of this version. First retrieval gives only an upper bound.
   * 该版本记录已知的最早可得时刻。首次取得时间只能给出上界。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Basis for availability. Omit if unassessed. Leave available_at empty for unknown.
   * 可得时间的认定依据。未认定时省略依据并保留已有时间。依据为 unknown 时可得时间须留空。
   */
  available_at_basis?: AvailabilityBasis;
  /**
   * Evidence supporting the record.
   * 支撑记录的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Code identifying the measure applied to the subject.
   * 作用于主体的度量编码。
   */
  measure?: string;
  /**
   * End date of a duration or reference date of an instant measurement.
   * 期间型度量的结束日期或时点型度量的基准日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  period_end?: string;
  /**
   * Start date of a duration measurement.
   * 期间型度量的起始日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  period_start?: string;
  /**
   * Source that relayed this version's availability time. Omit for direct retrieval.
   * 转述该版本可得时间的来源。直接取得时留空，转述发布方标明的时间时依据仍为 published。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  relayed_by_source?: string;
  /**
   * Revision number within the subject, measure and period.
   * 同一主体、度量及期间内的修订序号。
   */
  revision?: number;
  /**
   * Origin of the record.
   * 记录的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * Identifier of the measured subject in its type.
   * 被度量主体在其类型中的标识。
   */
  subject_id?: string;
  /**
   * Object type of the measured subject.
   * 被度量主体的对象类型。
   */
  subject_type?: SubjectType;
  /**
   * Unit of the numeric value.
   * 数值的计量单位。
   * Identifier of Unit. / 引用 Unit 的标识符。
   */
  unit?: string;
  /**
   * Numeric value of the measurement.
   * 度量的数值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  value?: string;
  /**
   * Textual value when the observation is not numeric.
   * 非数值观测的文本值。
   */
  value_text?: string;
}

/**
 * A versioned method used to produce a research judgment.
 * 用于生成研究判断且有版本的方法。
 */
export interface Methodology {
  /**
   * Stable code grouping versions of the same method.
   * 关联同一方法各版本的稳定编码。
   */
  code: string;
  /**
   * Human-readable explanation of the method.
   * 便于阅读的方法说明。
   */
  description?: string;
  /**
   * Digest of the versioned computational formula.
   * 带版本的计算公式摘要。
   */
  formula_hash?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Time at which the publication was made available.
   * 发布内容可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  published_at?: string;
  /**
   * Publication lifecycle state of the method.
   * 方法的发布生命周期状态。
   */
  status?: MethodologyStatus;
  /**
   * Version identifying the method definition.
   * 标识方法定义的版本号。
   */
  version: string;
}

/**
 * A dated net asset valuation for a fund or one of its share classes.
 * 基金或某个份额类别在特定日期的净资产估值。
 */
export interface NavRecord {
  /**
   * Valuation date for the net assets.
   * 净资产估值基准日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  as_of: string;
  /**
   * Earliest time at which this NAV version was available.
   * 该净值版本最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Currency in which the NAV is reported.
   * 报告净值所用的货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Evidence supporting this NAV version.
   * 支撑该净值版本的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Fund to which the NAV applies.
   * 净值所属的基金。
   * Identifier of Fund. / 引用 Fund 的标识符。
   */
  fund: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Net asset value per share or unit.
   * 每股或每单位份额的净资产值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  nav_per_unit?: string;
  /**
   * Revision number for the same date and fund or share class.
   * 同一日期及基金或份额类别下的修订序号。
   */
  revision?: number;
  /**
   * Share class valued by the record, when applicable.
   * 适用时本记录估值的份额类别。
   */
  share_class?: string;
  /**
   * Publication or revision state of the NAV.
   * 净值的发布或修订状态。
   */
  status?: NavStatus;
  /**
   * Total net asset value of the fund or share class.
   * 基金或份额类别的净资产总值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  total_nav?: string;
}

/**
 * One vintage of a period value in a statistical series.
 * 统计序列某一期间数值的一个发布版本。
 */
export interface Observation extends Measurement {
  /**
   * Statistical series containing this observation.
   * 包含该观测值的统计序列。
   * Identifier of Series. / 引用 Series 的标识符。
   */
  series: string;
  /**
   * Release date identifying this vintage of the observation.
   * 标识该观测值发布版本的日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  vintage?: string;
}

/**
 * An option contract giving its holder a right over an underlying instrument.
 * 赋予持有人对标的工具行权权利的期权合约。
 */
export interface OptionContract extends Instrument {
  /**
   * Whether the option grants a buy or sell right.
   * 期权授予买入权还是卖出权。
   */
  call_put?: CallPut;
  /**
   * Timing convention for exercise rights.
   * 行权权利的时间规则。
   */
  exercise_style?: ExerciseStyle;
  /**
   * Contract expiry date.
   * 合约到期日。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  expiry?: string;
  /**
   * Underlying units represented by one contract.
   * 每份合约代表的标的单位数。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  multiplier?: string;
  /**
   * Contractual exercise price.
   * 约定的行权价格。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  strike?: string;
  /**
   * Instrument subject to the option right.
   * 期权权利针对的标的工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  underlying?: string;
}

/**
 * A grouping used to aggregate holdings for a fund or individual investor.
 * 为基金或个人投资者归集持仓的组合。
 */
export interface Portfolio {
  /**
   * Fund whose holdings are grouped in the portfolio.
   * 该组合归集持仓所对应的基金。
   * Identifier of Fund. / 引用 Fund 的标识符。
   */
  fund?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Human-readable display name.
   * 用于展示的可读名称。
   */
  name?: string;
  /**
   * Kind of investment owner associated with the portfolio.
   * 组合关联的投资所有人类别。
   */
  owner_kind?: PortfolioOwnerKind;
  /**
   * Strategy designation associated with the portfolio.
   * 组合关联的投资策略标记。
   */
  strategy?: string;
}

/**
 * A dated holding and valuation of an instrument within a portfolio.
 * 组合对某金融工具的特定日期持有量和估值。
 */
export interface Position {
  /**
   * Account in which the instrument is held.
   * 持有该工具的账户。
   * Identifier of Account. / 引用 Account 的标识符。
   */
  account?: string;
  /**
   * Date to which the holding and valuation apply.
   * 持仓和估值对应的基准日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  as_of: string;
  /**
   * Earliest time at which this position snapshot was available.
   * 该持仓快照最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Average acquisition cost per instrument unit.
   * 每单位工具的平均取得成本。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  avg_cost?: string;
  /**
   * Currency of the holding valuation.
   * 持仓估值的货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Evidence supporting this position snapshot.
   * 支撑该持仓快照的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Financial exposure attributed to the holding.
   * 该持仓对应的金融风险敞口。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  exposure?: string;
  /**
   * Exchange rate used to translate the valuation.
   * 进行估值货币换算时使用的汇率。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  fx_rate?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Financial instrument held by the portfolio.
   * 组合持有的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument: string;
  /**
   * Market price per unit used for the valuation.
   * 用于估值的单位市场价格。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  market_price?: string;
  /**
   * Market value of the holding.
   * 持仓的市场价值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  market_value?: string;
  /**
   * Portfolio in which the holding is recorded.
   * 记录该持仓的组合。
   * Identifier of Portfolio. / 引用 Portfolio 的标识符。
   */
  portfolio: string;
  /**
   * Number of instrument units held.
   * 持有的工具单位数。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  quantity?: string;
  /**
   * Long or short orientation of the holding.
   * 持仓的多头或空头方向。
   */
  side?: PositionSide;
}

/**
 * A traded or calculated price, including adjusted prices and exchange rates.
 * 成交价或计算价格，包括复权价格和汇率。
 */
export interface Price extends Measurement {
  /**
   * Corporate action adjustment convention for historical prices.
   * 历史价格采用的公司行动复权方式。
   */
  adjustment?: PriceAdjustment;
  /**
   * Base currency of an exchange rate.
   * 汇率中的基础货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  base_currency?: string;
  /**
   * Kind of price or rate represented by the measurement.
   * 该度量所表示的价格或汇率类型。
   */
  price_type?: PriceType;
  /**
   * Quote currency of an exchange rate.
   * 汇率中的报价货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  quote_currency?: string;
}

/**
 * The role of a legal entity that publishes statistical series.
 * 法人发布统计序列时承担的角色。
 */
export interface Publisher {
  /**
   * Legal entity fulfilling the publisher role.
   * 担任发布机构角色的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  entity: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Type of organization acting as publisher.
   * 担任发布机构角色的组织类型。
   */
  publisher_kind?: PublisherKind;
}

/**
 * A discrepancy between two operational sources and its resolution status.
 * 两个运营来源之间的对账差异及处置状态。
 */
export interface ReconciliationItem {
  /**
   * Business date to which the discrepancy applies.
   * 对账差异对应的业务日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  as_of?: string;
  /**
   * Earliest time at which these reconciliation values were available.
   * 这些对账数值最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * First source value minus second source value.
   * 第一个来源数值减去第二个来源数值所得差额。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  difference?: string;
  /**
   * Evidence supporting the reconciliation values.
   * 支撑对账数值的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Fund affected by the discrepancy.
   * 受到差异影响的基金。
   * Identifier of Fund. / 引用 Fund 的标识符。
   */
  fund?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Instrument affected by the discrepancy.
   * 受到差异影响的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument?: string;
  /**
   * Designation of the first source being compared.
   * 参加对比的第一个来源标记。
   */
  left_source?: string;
  /**
   * Numeric value provided by the first source.
   * 第一个来源提供的数值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  left_value?: string;
  /**
   * Operational record category being reconciled.
   * 正在对账的运营记录类别。
   */
  recon_kind?: ReconciliationKind;
  /**
   * Explanation of how the discrepancy was addressed.
   * 差异处置方式说明。
   */
  resolution_note?: string;
  /**
   * Designation of the second source being compared.
   * 参加对比的第二个来源标记。
   */
  right_source?: string;
  /**
   * Numeric value provided by the second source.
   * 第二个来源提供的数值。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  right_value?: string;
  /**
   * Disposition state of the discrepancy.
   * 差异的处置状态。
   */
  status?: ReconciliationStatus;
}

/**
 * A reported financial fact with filing context and consolidation scope.
 * 带申报上下文及合并范围的财务披露事实。
 */
export interface ReportedFact extends Measurement {
  /**
   * Whether the fact reflects the original or restated basis.
   * 该事实采用原始披露还是重述口径。
   */
  basis?: ReportingBasis;
  /**
   * Canonical reporting concept measured by the fact.
   * 该事实计量的规范财务概念。
   * Identifier of Concept. / 引用 Concept 的标识符。
   */
  concept: string;
  /**
   * Consolidation scope of the reporting entity.
   * 报告主体的合并范围。
   */
  consolidation?: ConsolidationScope;
  /**
   * Filing from which the fact was obtained.
   * 披露该事实的申报。
   * Identifier of Filing. / 引用 Filing 的标识符。
   */
  filing?: string;
  /**
   * Source taxonomy element from which the fact was extracted.
   * 提取该事实所用的源分类标准元素。
   */
  source_element?: string;
  /**
   * Lifecycle or review state of the fact.
   * 事实的生命周期或审核状态。
   */
  status?: ReportedFactStatus;
}

/**
 * Metadata for an external research publication and its coverage.
 * 外部研究报告的出版及覆盖元数据。
 */
export interface ResearchReport {
  /**
   * Names listed in the report's analyst byline.
   * 研报署名分析师的姓名。
   */
  analyst_names?: string[];
  /**
   * Earliest time at which this report and target price were available.
   * 该研报及目标价格最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Document carrying the research report content.
   * 承载研报内容的文件。
   * Identifier of Document. / 引用 Document 的标识符。
   */
  document?: string;
  /**
   * Evidence supporting the reported target price or other metadata.
   * 支撑目标价格或其他元数据的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Institution responsible for publishing the report.
   * 负责发布研报的机构法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  institution?: string;
  /**
   * BCP 47 language tag of the report.
   * 研报的 BCP 47 语言标签。
   */
  language?: string;
  /**
   * Licence governing access and display of the report.
   * 约束研报访问和展示的许可。
   * Identifier of Licence. / 引用 Licence 的标识符。
   */
  licence?: string;
  /**
   * Time at which the publication was made available.
   * 发布内容可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  published_at?: string;
  /**
   * Rating stated by the originating research institution.
   * 原发布机构给出的评级。
   */
  rating?: string;
  /**
   * Typed subjects covered by the report.
   * 研报覆盖的带类型主体。
   */
  subjects?: SubjectRef[];
  /**
   * Currency of the target price.
   * 目标价格的计价货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  target_currency?: string;
  /**
   * Price target stated in the report.
   * 研报给出的目标价格。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  target_price?: string;
  /**
   * Title as displayed on the publication.
   * 出版物上展示的标题。
   */
  title?: string;
}

/**
 * A published statistical series distinguished by indicator, geography, frequency and adjustment.
 * 按指标、地区、频率及季调方式区分的统计发布序列。
 */
export interface Series {
  /**
   * Country or area covered by the series.
   * 序列覆盖的国家或地区。
   * Identifier of Country. / 引用 Country 的标识符。
   */
  country?: string;
  /**
   * Observation frequency of the series.
   * 序列的观测频率。
   */
  frequency?: SeriesFrequency;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Indicator measured by this series.
   * 本序列度量的经济指标。
   * Identifier of EconomicIndicator. / 引用 EconomicIndicator 的标识符。
   */
  indicator: string;
  /**
   * Organization role publishing the series.
   * 发布该序列的机构角色。
   * Identifier of Publisher. / 引用 Publisher 的标识符。
   */
  publisher?: string;
  /**
   * Seasonality and annualization convention of the series.
   * 序列采用的季节调整及年率化规则。
   */
  seasonal_adjustment?: SeasonalAdjustment;
  /**
   * Source from which the series is obtained.
   * 获取该序列的数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  source?: string;
  /**
   * Series identifier as issued by the source.
   * 来源分配的序列标识。
   */
  source_series_code?: string;
  /**
   * Default reporting unit of the series.
   * 序列的默认报告单位。
   * Identifier of Unit. / 引用 Unit 的标识符。
   */
  unit?: string;
}

/**
 * A primary, supplier or derived origin of research data.
 * 研究数据的一手、供应商或衍生来源。
 */
export interface Source {
  /**
   * Local identifier of the data source.
   * 数据来源的本地标识。
   */
  code: string;
  /**
   * Public landing address of the data source.
   * 数据来源的公开主页地址。
   */
  homepage?: string;
  /**
   * Origin category of the data source.
   * 数据来源的性质类别。
   */
  kind?: SourceKind;
  /**
   * Human-readable display name.
   * 用于展示的可读名称。
   */
  name?: string;
  /**
   * Legal entity operating the data source.
   * 运营该数据来源的法人。
   * Identifier of LegalEntity. / 引用 LegalEntity 的标识符。
   */
  operator?: string;
  /**
   * Source from which this data source derives its content.
   * 该来源的上游数据来源。
   * Identifier of Source. / 引用 Source 的标识符。
   */
  upstream?: string;
}

/**
 * Embedded pair identifying the type and identifier of a subject.
 * 由对象类型和对象标识组成的内嵌主体引用。
 */
export interface SubjectRef {
  /**
   * Identifier of the subject in its type, using an internal UUID or a declared code key.
   * 主体在对应类型中的标识，使用内部 UUID 或该类型声明的编码键。
   */
  subject_id: string;
  /**
   * Object type of the subject.
   * 主体的对象类型。
   */
  subject_type: SubjectType;
}

/**
 * A versioned research theme with covered subjects and evidence.
 * 带版本、覆盖主体及证据的研究专题。
 */
export interface Topic {
  /**
   * Evidence supporting the research topic.
   * 支撑该研究专题的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string[];
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Time at which the publication was made available.
   * 发布内容可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  published_at?: string;
  /**
   * Publication lifecycle state of the topic.
   * 专题的发布生命周期状态。
   */
  status?: TopicStatus;
  /**
   * Typed subjects included in the research topic.
   * 研究专题涵盖的带类型主体。
   */
  subjects?: SubjectRef[];
  /**
   * English title of the research topic.
   * 研究专题的英文标题。
   */
  title_en?: string;
  /**
   * Chinese title of the research topic.
   * 研究专题的中文标题。
   */
  title_zh?: string;
  /**
   * Revision number of the research topic.
   * 研究专题的修订序号。
   */
  version?: number;
}

/**
 * An executed trade booking for a portfolio in a financial instrument.
 * 组合针对某金融工具记录的一笔已执行成交。
 */
export interface Trade {
  /**
   * Account through which the trade was booked.
   * 记入成交所经的账户。
   * Identifier of Account. / 引用 Account 的标识符。
   */
  account?: string;
  /**
   * Earliest time at which this trade booking was available.
   * 该成交记录最早可得的时刻。
   * ISO 8601 date-time string. / ISO 8601 日期时间字符串。
   */
  available_at?: string;
  /**
   * Broker through which the trade was executed.
   * 执行该成交所经的经纪商。
   * Identifier of Broker. / 引用 Broker 的标识符。
   */
  broker?: string;
  /**
   * Currency in which the price and notional are stated.
   * 成交价格及名义金额所用货币。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Evidence supporting this trade booking.
   * 支撑该成交记录的证据。
   * Identifier of Evidence. / 引用 Evidence 的标识符。
   */
  evidence?: string;
  /**
   * Trade reference assigned by an external system.
   * 外部系统分配的成交引用。
   */
  external_ref?: string;
  /**
   * Fees associated with executing or settling the trade.
   * 执行或结算成交所产生的费用。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  fees?: string;
  /**
   * Exchange rate used for trade reporting.
   * 交易报告采用的汇率。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  fx_rate?: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Financial instrument bought or sold.
   * 买卖的金融工具。
   * Identifier of Instrument. / 引用 Instrument 的标识符。
   */
  instrument: string;
  /**
   * Trading listing or counter on which the trade was executed, when applicable.
   * 适用时的成交上市柜台。
   * Identifier of Listing. / 引用 Listing 的标识符。
   */
  listing?: string;
  /**
   * Trade notional amount before fees.
   * 不含费用的成交名义金额。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  notional?: string;
  /**
   * Portfolio to which the trade was booked.
   * 记入成交的组合。
   * Identifier of Portfolio. / 引用 Portfolio 的标识符。
   */
  portfolio: string;
  /**
   * Execution price per instrument unit.
   * 每单位工具的成交价格。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  price?: string;
  /**
   * Number of instrument units executed.
   * 成交的工具单位数。
   * Decimal string preserves precision. / 以十进制字符串保留精度。
   */
  quantity?: string;
  /**
   * Contractual settlement date for the trade.
   * 成交的约定结算日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  settle_date?: string;
  /**
   * Buy, sell, short sale or cover direction.
   * 买入、卖出、卖空或回补方向。
   */
  side?: TradeSide;
  /**
   * Date on which the trade executed.
   * 成交的交易日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  trade_date: string;
}

/**
 * The trading availability of a particular exchange on a date.
 * 某交易场所在特定日期的开市安排。
 */
export interface TradingCalendar {
  /**
   * Calendar date in the exchange local time zone.
   * 按交易场所当地时区确定的日期。
   * ISO 8601 date string. / ISO 8601 日期字符串。
   */
  date: string;
  /**
   * Venue whose trading schedule is described.
   * 该日历记录对应的交易场所。
   * Identifier of Exchange. / 引用 Exchange 的标识符。
   */
  exchange: string;
  /**
   * Opaque internal UUID of the object.
   * 对象的不透明内部 UUID。
   */
  id: string;
  /**
   * Whether the exchange is open for trading that day.
   * 交易场所当天是否开市。
   */
  is_open: boolean;
  /**
   * Optional details about trading session exceptions.
   * 对交易时段例外情况的补充说明。
   */
  session_note?: string;
}

/**
 * A unit used to interpret a numeric measurement.
 * 解释度量数值所用的计量单位。
 */
export interface Unit {
  /**
   * Unique code of the measurement unit.
   * 计量单位的唯一编码。
   */
  code: string;
  /**
   * Currency component for monetary or per-share units.
   * 货币单位或每股货币单位中的货币成分。
   * Identifier of Currency. / 引用 Currency 的标识符。
   */
  currency?: string;
  /**
   * Human-readable explanation of the unit.
   * 便于阅读的单位说明。
   */
  description?: string;
  /**
   * Category of measurement unit.
   * 计量单位类别。
   */
  kind?: UnitKind;
}
