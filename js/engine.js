/**
 * 山河对弈 · 规则引擎（纯逻辑，无 DOM，可在浏览器与 Node 中运行）
 * 地图颜色只是游戏状态的渲染结果，所有规则判断都在这里。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ALL_PLAYERS = ['red', 'blue', 'green', 'gold', 'brown', 'purple', 'cyan', 'pink', 'orange', 'lime', 'teal', 'indigo', 'maroon', 'slate', 'sky', 'olive', 'coral', 'amber', 'magenta', 'violet', 'navy', 'mint', 'rose', 'sand', 'jade', 'cobalt', 'plum', 'aqua', 'bronze', 'salmon', 'lavender', 'emerald', 'charcoal', 'ivory', 'cerulean', 'rust'];
  const OPP = { red: 'blue', blue: 'red' };
  const PNAME = { red: '红方', blue: '蓝方', green: '绿方', gold: '黄方', brown: '棕方', purple: '紫方', cyan: '青方', pink: '粉方', orange: '橙方', lime: '黄绿方', teal: '深青方', indigo: '靛蓝方', maroon: '栗红方', slate: '钢灰方', sky: '冰蓝方', olive: '橄榄方', coral: '珊瑚方', amber: '琥珀方', magenta: '洋红方', violet: '紫罗兰方', navy: '藏青方', mint: '薄荷方', rose: '玫瑰方', sand: '砂金方', jade: '翡翠方', cobalt: '钴蓝方', plum: '梅紫方', aqua: '水青方', bronze: '青铜方', salmon: '鲑粉方', lavender: '薰衣草方', emerald: '翠绿方', charcoal: '炭灰方', ivory: '象牙方', cerulean: '天青方', rust: '铁锈方' };
  const TERRAIN_NAME = { plain: '平原', hill: '丘陵', mountain: '山地', plateau: '高原' };
  const DIR_NAME = { econ: '经济开发', transport: '交通建设', defense: '防御建设', balanced: '综合发展' };
  const TRAIT_NAME = { commercial: '商业中心', hub: '交通枢纽', political: '政治中心', regional: '区域中心', barrier: '天然屏障' };
  const RES_NAME = { energy: '能源', steel: '钢铁', grain: '粮仓', rare: '稀土' };
  const RES_ICON = { energy: '⚡', steel: '⚙', grain: '🌾', rare: '💎' };

  // ------------------------------------------------------------------ 规则参数
  const BASE_RULES = {
    rounds: 30, ap: 3, startGold: 5, goldCap: 15,
    baseIncome: 2, territoryIncomeCap: 5, capitalIncome: 2,
    leftoverApGold: 2, leftoverApGoldCap: 6,
    cost: { expand: { ap: 1, gold: 1 }, attack: { ap: 2, gold: 2 }, build: { ap: 1, gold: 2 }, scout: { ap: 1, gold: 0 } },
    maxLevel: 3, capitalLevel: 2,
    baseAtk: 3, baseDef: 3, supportCap: 2, atkSupportCap: 2,
    terrain: { plain: 0, hill: 1, mountain: 2, plateau: 2 },
    provinceRatio: 0.6, provinceGold: 1, provinceScore: 1,
    pointsProvCap: 2, pointsCoast: 1, pointsHub: 2, pointsCapitalCapture: 5, pointsCapitalLoss: 5,
    winTerritoryRatio: 0.6, leadDiff: 25, leadRounds: 3,
    capitalMinDistance: 3,
    siege: false, siegeBonus: 1,
    secondMoverAp: 0, comebackDiff: 0, comebackAp: 1,
    // ---- V2.0 城市特色规则（city=true 时启用）
    city: false, capitalPool: false, expandScale: 0, expandEcon: 0, pointsByS: false, pointsBySBase: 2,
    cityBaseIncome: 3, cityOutputCap: 8, cityIncomeCap: 15, expandLogisticsExtra: 1,
    zoneRatio: 0.6, zonePoints: 1,
    // ---- V2.0 平衡参数（city=true 时生效；默认值=文档原值）
    cityAtkBase: 4, cityDefBase: 4, cityDefBonusCap: 6, barrierBonus: 2,
    citySurround: false, citySurroundBonus: 1, citySurroundMin: 3,
    provinceScoreCap: 0, regionScoreCap: 0, zoneCap: 0, strategicCap: 0, politicalS3: 1, politicalEvery: 1, politicalCap: 0,
    cityCost: { attack: { ap: 2, gold: 3 }, fort: { ap: 1, gold: 3 }, fortress: { ap: 2, gold: 7 }, commerce: { ap: 2, gold: 5 }, transport: { ap: 2, gold: 4 }, develop: { ap: 1, gold: 2 } },
    ports: false, industry: false, economyCap: false, rail: false,
    railDamage: false, railRepair: false, railNetwork: false, marketNetwork: false,
    cityDefenseLayers: false, fortUpgrade: false, mobilize: false, industrySiege: false,
    industryBaseCost: 5, railRepairCost: { ap: 1, gold: 2 }, mobilizeCost: 4, customRailCap: 6,
    isolatedDefensePenalty: 0, isolationKeepsFort: false, persistentIsolation: false,
    isolatedPersistentPenalty: 0, isolationLatePenalty: 0, isolationLateFrom: 5, isolationCollapseRounds: 0, supplySiege: false, siegeBonusCap: 4,
    prepareCost: { ap: 2, gold: 6 }, prepareMax: 3,
    attackFree: false, attackOnce: false,
    frenzy: false, frenzyTaxFree: 25, frenzyTaxRate: 0.25, marketPairSoftFrom: 0, marketPairSoftGold: 1,
    frenzyRally: false, frenzyRallyBase: 8,
    allianceCost: { ap: 2, gold: 10 }, allianceJoinCost: { ap: 0, gold: 5 }, allianceInviteCost: { ap: 1, gold: 0 }, betrayalCost: 10, blocCap: 6, blocCallInterval: 5, blocCallCost: { ap: 1, gold: 5 },
    vassalTaxRate: 0.2, vassalTaxCap: 4, maxVassals: 3, vassalDefenseBonus: 1, vassalProtectRounds: 5, vassalProtectBonus: 1, vassalIndependenceCost: 10, vassalIndependenceRatio: 0.6, vassalIndependenceEpoch: 40,
    peaceTruceRounds: 5, peaceCooldownRounds: 5,
    marriageRounds: 8, marriageCost: 5, marriageIncome: 2, marriageBreakEpoch: 5, marriageBreakGold: 10, marriageResourceShare: true,
    railExpand: false, railExpandDiscount: 2, railExpandMax: 4,
    marketLink: false, marketPairCap: 3, marketPairGold: 2, marketPairScore: 1, marketPairScoreMin: 1, marketMobilizePairs: 2,
    industryLoot: false, industryLootGold: 3, industryLootSteal: 2, industryLootCooldown: 5, industryLootDamage: 1,
    resources: false, energyPairBonus: 1, energyIndustryDiscount: 2, steelDefenseBonus: 1, steelBuildDiscount: 1, grainExpandScale: 14,
    // ---- 剧情模式（世祚）
    story: false, storyVariant: 'v1', storyStartEpoch: 100, storyCapitalLoss: 35, storyLostScale: 30, storyKeyCap: 6, storyRoundLimit: 0, storyFirstRoundAttackOnce: true, storyFinalDuelTwoStartRound: 50,
    storyCapitalLossA: 25, storyCapitalGainA: 10, storyKeyLossA: 5, storyKeyPressureA: 1, storyKeyCapA: 3, storyStabilityA: 2, storyStabilityCapA: 80, storyCapitalImmunityRounds: 2,
    storyNetExemption: true, storyNewKeyOffset: true, storyExpansionRatio: 1.3, storyExpansionRecovery: 2,
    storyDominanceShare: 0.65, storyDominanceRatio: 1.8, storyDominanceRounds: 6, storyDominanceLoss: 1, storyDominanceLossStep: 1, storyDominanceLossEvery: 4, storyDominanceLossMax: 5,
    storyCoreRounds: 3, storyScorchFlips: 3, storyScorchRounds: 5,
    storyApShare1: 0.2, storyApShare2: 0.4, storyKeyExemptionEvery: 15,
    storyCityIncomeCap: 99, storyCityOutputCap: 12, storyGoldCap: 40, storyLateExhaustFrom: 50, storyFlipDecaySteps: 8, storyFlipDecayPower: 2,
    // ---- V4.0 战区指挥系统
    theaters: false, theaterMax: 5, theaterThresholds: [1, 15, 35, 60, 90], theaterRadius: 6,
    theaterHqCost: { ap: 1, gold: 6 }, theaterPostureCost: 3, theaterPostureCooldown: 2,
    theaterSupplyRounds: 3, theaterParalyzeRounds: 2,
    theaterOffenseUpkeep: 2, theaterMobileUpkeep: 1, theaterLogisticsSurplus: 2,
  };
  const THEATER_POSTURE = {
    offense: { name: '主攻', icon: '⚔', desc: '辖区出击攻 +1、军费 −1 金；代价：辖区防御 −1、维护 2 金/回合（全军限 1 个）' },
    defense: { name: '固守', icon: '🛡', desc: '辖区补给城防御 +1、额外抵消 1 点围攻；代价：辖区禁止发起主动进攻' },
    logistics: { name: '后勤', icon: '🚆', desc: '辖区建设/工业/修路 −1 金，≥3 补给城每回合盈余 +2 金；代价：辖区防御 −1' },
    mobile: { name: '机动', icon: '⚡', desc: '邻接扩张 −1 金、辖区抢修 0 AP、攻击孤立敌城 +1 攻；代价：维护 1 金/回合' },
  };
  const V2_RULES = { city: true, capitalPool: false, expandScale: 12, pointsByS: true, pointsBySBase: 2, provinceScoreCap: 3, regionScoreCap: 4, zoneCap: 1, strategicCap: 1, politicalEvery: 2, politicalCap: 8, cityAtkBase: 5, cityDefBonusCap: 4, siege: true, siegeBonus: 2, capitalLevel: 1, maxLevel: 2, goldCap: 25, startGold: 6, secondMoverAp: 1, comebackDiff: 12, comebackAp: 1 };
  const PRESETS = {
    v10: { label: 'V1.0 原始规则', desc: '严格按《山河对弈》V1.0 文档执行。', rules: {} },
    v11: { label: 'V1.1 包围修正', desc: '在 V1.0 基础上：进攻方的“支援”最多计 3 个相邻补给地区（防守方仍为 2）。必须包围目标才能突破；防守方靠建设和地形反制。', rules: { atkSupportCap: 3 } },
    v20: { label: 'V2.0 城市特色', desc: 'V2.0 城市规则：六维属性、城市等级、设施、特殊标签、发展方向、跨省战略区域；不含港口/海运支援。', rules: Object.assign({}, V2_RULES, { ports: false }) },
    v21: { label: 'V2.1 城市特色 + 港口', desc: '在 V2.0 城市规则基础上加入港口与海运：⚓ 枢纽港/区域港口提供跨海支援，跨海扩张费用减免；其余城市/区域规则不变。', rules: Object.assign({}, V2_RULES, { ports: true }) },
    v22: { label: 'V2.2 工业原型（预览）', desc: 'V2.1 基础上加入基础工业 I：I 不产生金币、不直接加攻防，只降低工事/要塞/交通设施的建设成本；同时高 E 城市产出封顶 2。当前默认采用 V3.1，V2.2 保留为工业对照。', rules: Object.assign({}, V2_RULES, { ports: true, industry: true, economyCap: true }) },
    v23: { label: 'V2.3 铁路原型（预览）', desc: '在 V2.2 基础上加入真实铁路干线骨架：沿线城市可建铁路站点组织运输，连续己方铁路可为前线提供最多 +1 支援；铁路不替代普通补给，不直接产金币。', rules: Object.assign({}, V2_RULES, { ports: true, industry: true, economyCap: true, rail: true }) },
    v24: { label: 'V2.4 铁路抢修（预览）', desc: '在 V2.3 基础上加入铁路战损：城市被攻占时，经过该城的铁路区段会中断；控制城市可花 1 AP + 2 金抢修，修复后恢复铁路支援。当前默认采用 V3.1。', rules: Object.assign({}, V2_RULES, { ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true }) },
    v26: { label: 'V2.6 铁路网络（预览）', desc: '在 V2.4 基础上加入轻量铁路工业网络：己方铁路站点连接到同一网络中的己方工业中心（有效 I≥3）时，工事/要塞/交通建设获得 -1 金折扣；与工业折扣取最高值，不叠加。区段中断会切断网络。当前当前默认采用 V3.1。', rules: Object.assign({}, V2_RULES, { ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true }) },
    v27: { label: 'V2.7 市场网络（预览）', desc: '在 V2.6 基础上加入只读市场接入识别：工业中心可通过连续己方铁路连接商业市场节点；当前只显示接入状态，不增加金币、AP 或战斗数值。', rules: Object.assign({}, V2_RULES, { ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true }) },
    v30: { label: 'V3.0 资源通道', desc: '在 V2.9 基础上加入 4 种控制型战略资源（⚡能源 / ⚙钢铁 / 🌾粮仓 / 💎稀土），产地需通过完好铁路/海运通道连通首都才点亮：⚡能源使产销配对上限 +1 且工业化 -2 金；⚙钢铁使己方带工事/要塞城市防守 +1 且工事/要塞/抢修 -1 金；🌾粮仓使断补给首回合免孤立惩罚且扩张涨价放缓；💎稀土（1/2/3+ 座分级）：1 座相邻补给城敌城破雾+破甲 1 点（钢铁/地形），2 座破甲升至 2 点（扩展至屏障/工事），3 座以上扩为 2 跳破雾且每回合额外 +1 战略分。同时攻防基础值调平为 4 vs 4 并取消后手首回合额外 AP。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      marketLink: true, marketPairCap: 3, marketPairGold: 2, marketPairScore: 1, marketMobilizePairs: 2,
      industryLoot: true, industryLootGold: 3, industryLootSteal: 2, industryLootCooldown: 5, industryLootDamage: 1,
      resources: true, energyPairBonus: 1, energyIndustryDiscount: 2, steelDefenseBonus: 1, steelBuildDiscount: 1, grainExpandScale: 14,
      cityAtkBase: 4, cityDefBase: 4, secondMoverAp: 0, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 4,
      cityOutputCap: 6, cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v31: { label: 'V3.1 结算收紧', desc: 'V3.1 结算试验：省份得分上限 3→2，区域分总上限 4→3，产销网络至少 2 组配对才提供 +1 战略分；领土分、首占分、政治中心、首都攻陷及全部 4 种战略资源（⚡能源 / ⚙钢铁 / 🌾粮仓 / 💎稀土）保持 V3.0。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      marketLink: true, marketPairCap: 3, marketPairGold: 2, marketPairScore: 1, marketPairScoreMin: 2, marketMobilizePairs: 2,
      industryLoot: true, industryLootGold: 3, industryLootSteal: 2, industryLootCooldown: 5, industryLootDamage: 1,
      resources: true, energyPairBonus: 1, energyIndustryDiscount: 2, steelDefenseBonus: 1, steelBuildDiscount: 1, grainExpandScale: 14,
      cityAtkBase: 4, cityDefBase: 4, secondMoverAp: 0, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 4,
      provinceScoreCap: 2, regionScoreCap: 3,
      cityOutputCap: 6, cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v40: { label: 'V4.0 战区指挥（推荐）', desc: '在 V3.1 全部规则基础上开启「战区指挥」系统：随领土解锁 1～5 个战区司令部，城市自动沿铁路/陆路吸附至最近司令部；司令部自带 3 回合次级补给源，被敌攻陷斩首将令原辖区陷入 2 回合指挥瘫痪；各战区可独立切换 ⚔主攻 / 🛡固守 / 🚆后勤 / ⚡机动 四种有代价的战略态势。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      marketLink: true, marketPairCap: 3, marketPairGold: 2, marketPairScore: 1, marketPairScoreMin: 2, marketMobilizePairs: 2,
      industryLoot: true, industryLootGold: 3, industryLootSteal: 2, industryLootCooldown: 5, industryLootDamage: 1,
      resources: true, energyPairBonus: 1, energyIndustryDiscount: 2, steelDefenseBonus: 1, steelBuildDiscount: 1, grainExpandScale: 14,
      cityAtkBase: 4, cityDefBase: 4, secondMoverAp: 0, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 4,
      provinceScoreCap: 2, regionScoreCap: 3,
      cityOutputCap: 6, cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
      theaters: true,
    }) },
    v29m: { label: 'V2.9 产销网络', desc: '在 V2.8 基础上打通工业、商业与铁水联运：同一连续铁路/海运网（含渡口与枢纽港海运互通）内的工业中心（I≥3 站点/港口）与商业市场（商业中心/商业设施）自动配对（上限 3 组），每组 +2 金（普通城市产出上限 6）、≥1 组 +1 战略分、≥2 组每回合 1 次建设/抢修 -1 AP；攻占敌方工业中心触发战时缴获（+3 金，扣敌最多 2 金，工业化受损 -1，单城冷却 5 回合）。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      marketLink: true, marketPairCap: 3, marketPairGold: 2, marketPairScore: 1, marketMobilizePairs: 2,
      industryLoot: true, industryLootGold: 3, industryLootSteal: 2, industryLootCooldown: 5, industryLootDamage: 1,
      cityDefBase: 4, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 4,
      cityOutputCap: 6, cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v28: { label: 'V2.8 综合', desc: 'V2.8 综合版：防御分层、工事升级要塞、工业围攻抵抗、金币与战备动员、0AP 但每回合一次的进攻、孤立与持续孤立惩罚、孤立围攻、沿铁路扩张 -2 全部启用。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      cityDefBase: 4, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 3,
      cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v29: { label: 'V2.9 铁路扩张（预览）', desc: '在 V2.8 基础上加入沿铁路扩张优惠：从己方补给铁路站点沿未损坏铁路区段扩张到中立城市，金币至少 -2。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      cityDefBase: 4, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 3,
      cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v28s: { label: 'V2.8-Supply（预览）', desc: '在 V2.8 基础上加入补给战：孤立立即 -1 防御、工事等级不再因断供下降、持续孤立额外 -1、孤立目标围攻 +1；用于验证补给战略。', rules: Object.assign({}, V2_RULES, {
      ports: true, industry: true, economyCap: true, rail: true, railDamage: true, railRepair: true, railNetwork: true, marketNetwork: true,
      cityDefBase: 4, cityDefenseLayers: true, fortUpgrade: true, mobilize: true, industrySiege: true,
      citySurround: true, citySurroundMin: 3, citySurroundBonus: 1,
      attackFree: true, attackOnce: true,
      railExpand: true, railExpandDiscount: 2,
      cityIncomeCap: 12, goldCap: 25, startGold: 6,
      industryBaseCost: 6, railRepairCost: { ap: 1, gold: 3 }, mobilizeCost: 4,
      isolatedDefensePenalty: 1, isolationKeepsFort: true, persistentIsolation: true, isolatedPersistentPenalty: 1, isolationLatePenalty: 1, isolationLateFrom: 5, isolationCollapseRounds: 10,
      supplySiege: true, siegeBonusCap: 3,
      cityCost: { attack: { ap: 2, gold: 4 }, fort: { ap: 1, gold: 4 }, fortress: { ap: 2, gold: 8 }, commerce: { ap: 2, gold: 6 }, transport: { ap: 2, gold: 5 }, develop: { ap: 1, gold: 2 } },
    }) },
    v12: { label: 'V1.2 平衡修正', desc: 'V1.1 基础上再加两条：后手方第 1 回合多 1 AP（补偿先手节奏）；总积分落后对手 12 分以上的一方，行动阶段多 1 AP（反制滚雪球）。', rules: { atkSupportCap: 3, secondMoverAp: 1, comebackDiff: 12, comebackAp: 1 } },
  };
  /** 狂热模式：取消金币/收入/产销的硬上限，改为软上限（囤积税、产销递减）；区域分/围攻等防滚雪球上限保留。 */
  const FRENZY_RULES = {
    frenzy: true, ap: 4, secondMoverAp: 1, goldCap: 999, cityIncomeCap: 99, cityOutputCap: 12,
    marketPairCap: 6, marketPairSoftFrom: 3, marketPairSoftGold: 1,
    frenzyTaxFree: 25, frenzyTaxRate: 0.25,
    frenzyRally: true, frenzyRallyBase: 8,
  };
  function makeRules(presetKey) {
    const p = PRESETS[presetKey] || PRESETS.v10;
    return Object.assign({}, BASE_RULES, p.rules, { preset: presetKey in PRESETS ? presetKey : 'v10' });
  }

  // ------------------------------------------------------------------ 地图图结构
  /**
   * @param data  window.GAME_DATA
   * @param opts  { sea: 是否开启跨海渡口, sar: 是否纳入港澳台 }
   */
  function buildGraph(data, opts) {
    opts = opts || {};
    const R = {};
    for (const r of data.regions) R[r.id] = r;
    const only = opts.only ? (opts.only instanceof Set ? opts.only : new Set(opts.only)) : null;
    const allowed = (r) => (!only || only.has(r.id)) && (opts.sar || r.kind !== 'sar');
    // 陆地邻接
    const land = {}; const sea = {};
    for (const r of data.regions) { land[r.id] = []; sea[r.id] = []; }
    for (const r of data.regions) {
      if (!allowed(r)) continue;
      for (const n of r.nb) if (allowed(R[n])) land[r.id].push(n);
    }
    // 海运渡口：opts.sea 开启全部；仅纳入港澳台时，港澳台相关渡口自动生效
    const useSea = (a, b) => opts.sea || (opts.sar && (R[a].kind === 'sar' || R[b].kind === 'sar'));
    for (const [a, b] of data.seaLinks) {
      if (!allowed(R[a]) || !allowed(R[b]) || !useSea(a, b)) continue;
      sea[a].push(b); sea[b].push(a);
    }
    const nb = {};
    for (const r of data.regions) nb[r.id] = Array.from(new Set(land[r.id].concat(sea[r.id])));
    // 铁路：只保留双方都在本局地图内的区段
    const rail = {};
    for (const r of data.regions) rail[r.id] = [];
    const railSegments = (data.railSegments || []).filter((seg) => allowed(R[seg.from]) && allowed(R[seg.to]));
    for (const seg of railSegments) { rail[seg.from].push(seg.to); rail[seg.to].push(seg.from); }
    // 主陆地连通块（以北京为起点，仅陆地，用于地形/兼容判断）
    const start = data.regions.find((r) => r.short === '北京').id;
    const bfs = (adj) => { const seen = new Set([start]); const q = [start]; while (q.length) { const c = q.pop(); for (const n of adj[c]) if (!seen.has(n)) { seen.add(n); q.push(n); } } return seen; };
    const landMain = bfs(land);
    const playableSet = bfs(nb);
    const ids = data.regions.filter((r) => playableSet.has(r.id)).map((r) => r.id);
    const provinces = {};
    for (const p of data.provinces) provinces[p.id] = Object.assign({ ids: [], controllable: false }, p);
    for (const id of ids) provinces[R[id].pid].ids.push(id);
    for (const p of Object.values(provinces)) p.controllable = !p.muni && !p.sar && p.ids.length >= 2;
    return { data, R, ids, idSet: playableSet, nb, land, sea, rail, railSegments, railways: data.railways || [], landMain, provinces, opts: { sea: !!opts.sea, sar: !!opts.sar }, seaPairs: data.seaLinks.filter(([a, b]) => playableSet.has(a) && playableSet.has(b) && useSea(a, b)), seaCurves: (data.seaCurves || []).filter(([a, b]) => playableSet.has(a) && playableSet.has(b) && useSea(a, b)) };
  }

  function distance(g, a, b, limit) {
    if (a === b) return 0;
    let frontier = [a]; const seen = new Set([a]);
    for (let d = 1; d <= limit; d++) {
      const next = [];
      for (const c of frontier) for (const n of g.nb[c]) {
        if (n === b) return d;
        if (!seen.has(n)) { seen.add(n); next.push(n); }
      }
      frontier = next;
    }
    return Infinity;
  }

  // ------------------------------------------------------------------ 状态
  function newPlayer() { return { capital: null, gold: 0, ap: 0, s2: 0, s3: 0, pendingCapital: false, initialCapital: false, seen: {}, controlled: [], income: 0, incomeTotal: 0, seaRefundRound: 0, mobilizedRound: 0, attackedRound: 0, marketMobRound: 0, rarePierceRound: 0, allianceRound: 0, diploRound: 0, prep: 0 }; }
  function ensureBlocs(s) {
    if (Array.isArray(s.blocs)) {
      if (s.blocSeq == null) s.blocSeq = s.blocs.length;
      return s.blocs;
    }
    s.blocs = [];
    s.blocSeq = s.blocSeq || 0;
    if (s.alliances && Object.keys(s.alliances).length) {
      const seen = new Set();
      for (const a of Object.keys(s.alliances)) {
        const b = s.alliances[a];
        if (!b || seen.has(a) || seen.has(b)) continue;
        seen.add(a); seen.add(b);
        s.blocs.push({ id: 'b' + (++s.blocSeq), leader: a, members: [a, b], foundedRound: s.round || 1, lastCallRound: null, call: null });
      }
      delete s.alliances;
    }
    return s.blocs;
  }
  function findBloc(s, p) {
    if (!p) return null;
    return ensureBlocs(s).find((b) => b.members.includes(p)) || null;
  }
  function findBlocById(s, id) {
    return id ? ensureBlocs(s).find((b) => b.id === id) || null : null;
  }
  function isAllied(s, a, b) {
    if (!a) return false;
    if (b === undefined) return !!findBloc(s, a);
    if (a === b) return false;
    const bloc = findBloc(s, a);
    return !!bloc && bloc.members.includes(b);
  }
  function allianceCost(s) { return s.rules.allianceCost || { ap: 2, gold: 10 }; }
  function allianceJoinCost(s) { return s.rules.allianceJoinCost || { ap: 1, gold: 5 }; }
  function betrayalCost(s) { return s.rules.betrayalCost ?? 10; }
  function blocCap(s) {
    return Math.min(s.rules.blocCap ?? 6, Math.max(2, Math.ceil(alliancePlayerCount(s) / 2)));
  }
  function blocCallCost(s) { return s.rules.blocCallCost || { ap: 1, gold: 5 }; }
  function commandGroup(s,p) {
    const b = findBloc(s,p);
    if (!s.foreign || b) return b;
    const leader = vassalOf(s,p) || p;
    const followers = vassalsOf(s,leader);
    if (!followers.length) return null;
    const group = findBloc(s,leader);
    if (group && group.leader !== leader) return null;
    return group || {leader, members:[leader, ...followers], ...s.foreign.orders[leader]};
  }
  function activeBlocCall(s, p, target) {
    const b = commandGroup(s, p);
    if (!b || !b.call) return null;
    const c = b.call;
    if (s.round < c.fromRound || s.round > c.throughRound) return null;
    if (target !== undefined && c.target !== target) return null;
    if (target !== undefined && s.owner[target] && isAllied(s, p, s.owner[target])) return null;
    if (s.foreign && (!s.owner[c.target] || b.members.includes(s.owner[c.target]) || vassalOf(s,s.owner[c.target]) === b.leader)) return null;
    return c;
  }
  function blocCallGoldSave(s, p, id) {
    const c = activeBlocCall(s, p, id);
    return c && c.mode === 'gold' ? 2 : 0;
  }
  function blocCallAttackBonus(s, p, id) {
    const c = activeBlocCall(s, p, id);
    return c && c.mode === 'attack' ? 1 : 0;
  }
  function vassalOf(s, p) { return (s.vassalOf || {})[p] || null; }
  function vassalsOf(s, z) {
    const out = [];
    for (const [v, suz] of Object.entries(s.vassalOf || {})) if (suz === z) out.push(v);
    return out;
  }
  function vassalCap(s) {
    return Math.min(s.rules.maxVassals ?? 3, Math.max(1, Math.floor(s.order.length / 2)));
  }
  function activePact(s, a, b, type) {
    return (s.pacts || []).find((x) => x.until >= s.round
      && ((x.a === a && x.b === b) || (x.a === b && x.b === a))
      && (!type || x.type === type)) || null;
  }
  function sharesLandBorder(s, a, b) {
    if (!a || !b || a === b) return false;
    for (const id of s.g.ids) {
      if (s.owner[id] !== a) continue;
      for (const n of s.g.land[id]) if (s.owner[n] === b) return true;
    }
    return false;
  }
  function activeMarriageOf(s, p) {
    return (s.pacts || []).find((x) => x.type === 'marriage' && x.until >= s.round && (x.a === p || x.b === p)) || null;
  }
  function pactKey(a, b) { return [a, b].sort().join('|'); }
  // Bidirectional opinion (-100..+100), unified across campaign and standard modes.
  function opinion(s, a, b) { return (s.foreign ? s.foreign.rating : s.opinion)?.[a + '|' + b] ?? 0; }
  function mutual(s, a, b) { return Math.min(opinion(s, a, b), opinion(s, b, a)); }
  function attitude(n) {
    return n < -75 ? '宿敌' : n < -40 ? '敌视' : n < -15 ? '戒备' : n < 16 ? '中立' : n < 41 ? '友善' : n < 76 ? '亲密' : '信赖';
  }
  function shift(s, a, b, amount, back = amount) {
    if (!a || !b || a === b) return;
    const bag = s.foreign ? s.foreign.rating : (s.opinion ||= {});
    const clamp = n => Math.max(-100, Math.min(100, n));
    bag[a + '|' + b] = clamp(opinion(s, a, b) + amount);
    bag[b + '|' + a] = clamp(opinion(s, b, a) + back);
  }
  function initForeign(s, story) {
    if (!s.campaign) return;
    const rating = {}, status = {};
    s.foreign = { rating, status, visits: {}, orders: {}, extraBases: {}, events: {}, forts: {} };
    for (const p of s.order) {
      for (const o of s.order) {
        if (isAllied(s,p,o)) rating[p+'|'+o] = 55;
        else if (areLockedRivals(s,p,o)) rating[p+'|'+o] = story.id === '1926/7' ? -22 : -88;
      }
      const z = vassalOf(s,p);
      if (z) {
        status[p] = s.campaign.autonomous.includes(p) ? '自治' : s.campaign.loose.includes(p) ? '松散' : '直属';
        rating[p+'|'+z] = rating[z+'|'+p] = status[p] === '直属' ? 45 : 20;
      }
    }
    for (const [a,b,n] of story.grudges || []) rating[a+'|'+b] = rating[b+'|'+a] = -8*n;
    for (const [a,b,n,m=n] of s.campaign.ties) {
      rating[a+'|'+b] = n;
      rating[b+'|'+a] = m;
    }
  }
  function bond(s,p) { return vassalOf(s,p) ? s.foreign?.status[p] || '直属' : null; }
  function taxRate(s,p) {
    return bond(s,p) === '自治' ? 0.05 : bond(s,p) === '松散' ? 0.1 : s.rules.vassalTaxRate ?? 0.2;
  }
  function mayRealign(s,p,b) {
    return !!s.foreign && !!b && s.round >= s.campaign.exitAfter[p] && !s.foreign.events['switch|'+p] && !b.members.includes(s.campaign.switchSide[p]);
  }
  function canSecede(s,p) {
    const z = vassalOf(s,p);
    if (!z) return false;
    if (s.epoch && s.epoch[z] < (s.rules.vassalIndependenceEpoch ?? 40)) return true;
    if (territory(s,p) >= territory(s,z) * (s.rules.vassalIndependenceRatio ?? 0.6)) return true;
    if (bond(s,p) === '自治') return s.round >= 3;
    if (bond(s,p) === '松散') return s.round >= 5 || s.epoch[z] < 75 || s.players[z].pendingCapital;
    return false;
  }
  function independenceHint(s,p) {
    if (bond(s,p) === '自治') return '第3回合起可自主独立';
    if (bond(s,p) === '松散') return '第5回合起，或宗主迁都中、世祚低于75时可独立';
    return '领土达到宗主60%或宗主世祚低于40时可独立';
  }
  function blockedPartner(s,a,b) {
    return !!s.foreign && mutual(s,a,b) <= -60;
  }
  function passage(s,p,o) {
    return isAllied(s,p,o) && (!s.foreign || mutual(s,p,o) >= 16);
  }
  function joint(s,p,o) {
    return isAllied(s,p,o) && (!s.foreign || mutual(s,p,o) >= 41);
  }
  function sameSiegeCamp(s, p, by) {
    if (!p || !by) return false;
    return p === by || joint(s, p, by) || vassalOf(s, p) === by || vassalOf(s, by) === p;
  }
  function friendlySource(s,p,n) {
    return s.owner[n] === p && s.supplied[n] && s.storyFreshCapture?.[n] !== s.round;
  }
  // Only continuous, supplied allied land can serve as a staging route.
  function staging(s,p) {
    const key = 'route|' + p + '|' + s.round;
    if (s._cache?.[key]) return s._cache[key];
    const dist = {}, q = [];
    const grp = victoryGroup(s, p);
    const limit = grp ? 12 : 5;
    for (const id of s.g.ids) if (friendlySource(s,p,id)) { dist[id] = 0; q.push(id); }
    for (let k=0; k<q.length; k++) {
      const id = q[k];
      if (dist[id] >= limit) continue;
      for (const n of s.g.land[id]) {
        if (dist[n] !== undefined || !s.supplied[n] || s.storyFreshCapture?.[n] === s.round) continue;
        const no = s.owner[n];
        if (!joint(s, p, no) && !sameGroup(s, p, no)) continue;
        if (dist[id] >= 5 && !sameGroup(s, p, no)) continue;
        dist[n] = dist[id]+1;
        q.push(n);
      }
    }
    if (s._cache) s._cache[key] = dist;
    return dist;
  }
  function march(s,p,id) {
    if (!s.foreign || !id || !s.g.idSet.has(id)) return null;
    if (s.g.nb[id].some(n => friendlySource(s,p,n)) || resistanceAt(s,id) === p) return 0;
    if (!findBloc(s,p) || isAllied(s,p,s.owner[id])) return null;
    const dist = staging(s,p);
    let best = Infinity;
    for (const n of s.g.land[id]) if (dist[n] > 0) best = Math.min(best,dist[n]);
    return Number.isFinite(best) ? best : null;
  }
  function missionError(s,p,a) {
    const to = a.to;
    if (!s.foreign || !s.order.includes(to) || to === p || s.order.length < 3) return '请选择其他存活势力';
    if (s.foreign.visits[p] === s.round) return '本回合已遣使或援助';
    if (areLockedRivals(s,p,to)) return '锁定敌对阵营间不能遣使或援助';
    if (a.type === 'aid') {
      if (!isAllied(s,p,to) && vassalOf(s,p)!==to && vassalOf(s,to)!==p) return '只能援助盟友或宗藩伙伴';
      if (s.players[to].gold >= s.rules.goldCap) return '对方国库已满';
    } else if (opinion(s,to,p) >= 100) return '对方好感已满';
    return null;
  }
  function sendMission(s,p,a) {
    const to = a.to, aid = a.type === 'aid';
    const c = costOf(s,p,a);
    const amount = aid ? c.gold : 0;
    s.players[p].gold -= c.gold;
    s.players[p].ap -= c.ap;
    s.players[to].gold += amount;
    if (aid && s.politics) {
      const m = s.politics.merit[p], points = Math.min(6-m.aid, Math.ceil(amount/2), 3);
      m.aid += points; m.points += points;
    }
    s.foreign.visits[p] = s.round;
    shift(s,to,p,aid ? 12 : 8,aid ? 4 : 6);
    addLog(s,PNAME[p] + (aid ? '援助' + PNAME[to] + ' ' + amount + '金' : '向' + PNAME[to] + '遣使') + '，双方关系改善。');
    recomputeSupply(s);
    return {ok:true,type:a.type,gold:c.gold,ap:c.ap};
  }
  function settleRelations(s) {
    if (!s.foreign) return;
    for (const b of ensureBlocs(s)) {
      for (const p of b.members) for (const o of b.members) if (p !== o && opinion(s,p,o) < 75) shift(s,p,o,1,0);
    }
    for (const truce of s.pacts || []) if (truce.until >= s.round) shift(s,truce.a,truce.b,1);
    for (const [v,z] of Object.entries(s.vassalOf)) {
      if (!s.order.includes(v) || !s.order.includes(z)) continue;
      if (bond(s,v) === '松散' && s.epoch[z] < 75) shift(s,v,z,-5,0);
    }
  }
  function vassalProtectSpec(s, vassal) {
    const b = bond(s, vassal);
    if (b === '自治') return { rounds: 3, bonus: s.rules.vassalProtectBonus ?? 1 };
    if (b === '松散') return { rounds: s.rules.vassalProtectRounds ?? 5, bonus: s.rules.vassalProtectBonus ?? 1 };
    return { rounds: 2, bonus: 2 };
  }
  function vassalProtectBonus(s, p, id) {
    const owner = s.owner[id];
    if (!owner || !s.protect) return 0;
    const rec = s.protect[`${p}|${owner}`];
    if (!rec) return 0;
    if (typeof rec === 'number') return s.round <= rec ? (s.rules.vassalProtectBonus ?? 1) : 0;
    return rec.until && s.round <= rec.until ? (rec.bonus ?? (s.rules.vassalProtectBonus ?? 1)) : 0;
  }
  function vassalDefenseBonus(s, id) {
    const owner = s.owner[id];
    if (!owner || !vassalOf(s, owner)) return 0;
    if (bond(s, owner) === '自治') return 0;
    return s.rules.vassalDefenseBonus ?? 1;
  }
  function clearVassalFor(s, p) {
    if (!s.vassalOf) s.vassalOf = {};
    if (s.vassalOf[p]) delete s.vassalOf[p];
    let freed = 0;
    for (const [v, z] of Object.entries(s.vassalOf)) {
      if (z === p) { delete s.vassalOf[v]; freed++; }
    }
    if (freed) addLog(s, `${PNAME[p]}灭亡，其 ${freed} 个附庸自动独立。`);
    if (s.protect) for (const k of Object.keys(s.protect)) {
      const [z, v] = k.split('|');
      if (z === p || v === p) delete s.protect[k];
    }
  }
  function clearPactsFor(s, p) {
    if (!s.pacts) return;
    s.pacts = s.pacts.filter((x) => x.a !== p && x.b !== p);
  }
  function clearDiplomacyFor(s, p) {
    clearAllianceFor(s, p);
    clearVassalFor(s, p);
    clearPactsFor(s, p);
    if (s.diploOffer && (s.diploOffer.by === p || s.diploOffer.to === p)) s.diploOffer = null;
  }
  function enforceMarriageEligibility(s) {
    if (!s.pacts || !s.pacts.length) return;
    let changed = false;
    s.pacts = s.pacts.filter((x) => {
      if (x.type !== 'marriage' || x.until < s.round) return true;
      const ba = findBloc(s, x.a), bb = findBloc(s, x.b);
      if (ba && bb && ba === bb) {
        addLog(s, `${PNAME[x.a]}与${PNAME[x.b]}同属一个联盟，和亲自动结束。`);
        changed = true;
        return false;
      }
      return true;
    });
    if (changed) { bumpVer(s); recomputeSupply(s); }
  }
  function enforceVassalEligibility(s) {
    if (!s.vassalOf) return;
    const alive = s.order.filter((p) => s.players[p] && !s.players[p].out);
    let changed = false;
    for (const z of [...new Set(Object.values(s.vassalOf))]) {
      if (!alive.includes(z)) continue;
      const hierarchy = new Set([z, ...Object.keys(s.vassalOf).filter((v) => s.vassalOf[v] === z)]);
      if (alive.every((p) => hierarchy.has(p))) {
        for (const v of Object.keys(s.vassalOf)) if (s.vassalOf[v] === z) delete s.vassalOf[v];
        changed = true;
        addLog(s, `残局：${PNAME[z]}与其附庸已无第三方，附庸自动独立。`);
      }
    }
    if (changed) bumpVer(s);
  }
  function removeMemberFromBloc(s, bloc, p) {
    if (!bloc) return;
    const wasLeader = bloc.leader === p;
    bloc.members = bloc.members.filter((x) => x !== p);
    if (wasLeader) {
      bloc.leader = bloc.members[0] || null;
      bloc.call = null;
    }
    if (bloc.members.length < 2) {
      const i = ensureBlocs(s).indexOf(bloc);
      if (i >= 0) s.blocs.splice(i, 1);
    }
  }
  function clearAllianceFor(s, p) {
    const bloc = findBloc(s, p);
    if (bloc) {
      const id = bloc.id;
      const wasLeader = bloc.leader === p;
      removeMemberFromBloc(s, bloc, p);
      if (wasLeader && s.allianceOffer && s.allianceOffer.blocId === id) s.allianceOffer = null;
    }
    if (s.allianceOffer && (s.allianceOffer.by === p || s.allianceOffer.to === p)) s.allianceOffer = null;
  }
  function alliancePlayerCount(s) {
    return s.order.filter((p) => s.players[p] && !s.players[p].out).length;
  }
  function isBlocExternal(s, b, o) {
    if (!b || b.members.includes(o)) return false;
    const suz = vassalOf(s, o);
    return !(suz && b.members.includes(suz));
  }
  function hasBlocExternal(s, b) {
    return s.order.some((o) => s.players[o] && !s.players[o].out && isBlocExternal(s, b, o));
  }
  function areLockedRivals(s, a, b) {
    if (!a || !b || a === b) return false;
    const ba = findBloc(s, a), bb = findBloc(s, b);
    if (ba && bb && s.campaign?.nonRivals?.some(([x,y]) =>
      (ba.members.includes(x) && bb.members.includes(y)) ||
      (ba.members.includes(y) && bb.members.includes(x)))) return false;
    return !!(ba && bb && ba.id !== bb.id && ba.locked && bb.locked && hasBlocExternal(s, ba) && hasBlocExternal(s, bb));
  }
  function initPolitics(s, story) {
    const groups = story.blocs?.filter(b => b.victoryMode).map(b => ({
      ...b, members: b.members.filter(p => s.order.includes(p)),
      blocId: findBloc(s,b.leader)?.id
    })) || [];
    if (!groups.length) return;
    const merit = {};
    for (const p of s.order) merit[p] = { cities:0, capitals:0, provinces:0, calls:0, relief:0, aid:0, goals:0, losses:0, points:0 };
    s.politics = { groups, merit, seen:{}, surrendered:{}, ended:{} };
  }
  function victoryGroup(s,p) {
    return s.politics?.groups.find(g => g.victoryMode === 'shared' && g.members.includes(p));
  }
  function sameGroup(s,p,o) {
    return p !== o && !!victoryGroup(s,p)?.members.includes(o);
  }
  function groupControls(s,g) {
    return g.members.some(p => s.order.includes(p)) &&
      s.order.every(p => g.members.includes(p) || g.members.includes(vassalOf(s,p)));
  }
  function groupVictory(s) {
    if (!s.politics || s.phase !== 'playing' || s.order.some(p => s.epoch[p] <= 0)) return false;
    const group = s.politics.groups.find(g => g.victoryMode === 'shared' && groupControls(s,g));
    if (!group) return false;
    finish(s, group.members.find(p => s.order.includes(p)), group.name + '已消灭所有独立对手');
    return true;
  }
  function postwar(s) {
    const pol = s.politics;
    if (!pol || s.order.length < 2 || s.order.some(p => s.epoch[p] <= 0)) return;
    for (const g of pol.groups) {
      if (g.victoryMode === 'shared' || pol.ended[g.leader]) continue;
      const bloc = s.blocs.find(b => b.id === g.blocId);
      const enemy = pol.groups.find(x => x.leader === g.enemy);
      if (enemy ? enemy.members.some(p => s.order.includes(p)) : !bloc || hasBlocExternal(s,bloc)) continue;
      pol.ended[g.leader] = s.round;
      const members = (bloc?.members || g.members).filter(p => s.order.includes(p));
      if (!members.length) continue;
      if (bloc) s.blocs.splice(s.blocs.indexOf(bloc),1);
      s.allianceOffer = null;
      const transition = g.postwarEvent === 'postwar_china';
      if (transition) {
        for (const p of s.campaign.autonomous || []) {
          if (vassalOf(s,p) !== g.leader) continue;
          delete s.vassalOf[p];
          if (!members.includes(p)) members.push(p);
        }
        if (members.includes(g.leader) && members.includes(g.rival)) {
          shift(s,g.leader,g.rival,Math.min(0,-40-opinion(s,g.leader,g.rival)),Math.min(0,-40-opinion(s,g.rival,g.leader)));
        }
      }
      const until = s.round + g.postwarTruce;
      for (const [i,a] of members.entries()) for (const b of members.slice(i+1)) {
        const old = activePact(s,a,b,'peace');
        if (old) { old.until = Math.max(old.until,until); old.postwar = true; }
        else s.pacts.push({type:'peace',a,b,until,postwar:true});
      }
      addLog(s,(transition ? '抗战胜利，进入战后重组。自治势力恢复独立。' : '') +
        g.name + '解散。' + (members.length > 1 ? '各方停战至第' + until + '回合结束，之后可重新结盟。' : ''));
      bumpVer(s);
      recomputeSupply(s);
    }
  }

  // 首占、首失和解围按城市去重，集团成员共用首占记录。
  function captureMerit(s,p,id,defender,capital) {
    if (!s.politics) return;
    const { merit, seen } = s.politics, m = merit[p], d = merit[defender];
    const orig = s.startOwned[id], key = (victoryGroup(s,p)?.leader || p) + '|' + id;
    if (orig && orig !== p && !sameGroup(s,p,orig) && !seen[key]) {
      seen[key] = true;
      m.cities++; m.points += 3;
      if (info(s,id).provCap) { m.provinces++; m.points += 3; }
      if (capital) { m.capitals++; m.points += 10; }
      if (activeBlocCall(s,p,id)) { m.calls++; m.points += 5; }
    }
    if (orig === defender && !seen['loss|'+id]) {
      seen['loss|'+id] = true;
      d.losses += 3; d.points -= 3;
    }
    if (capital && !seen['cap|'+defender+'|'+id]) {
      seen['cap|'+defender+'|'+id] = true;
      d.losses += 10; d.points -= 10;
    }
    return s.g.ids.filter(x => !s.supplied[x] && !seen['relief|'+x] && isAllied(s,p,s.owner[x]));
  }
  function campaignStandings(s) {
    if (!s.politics) return [];
    const keys = s.g.ids.filter(id => storyKeyValue(s,id) > 0);
    const rows = [];
    for (const p of s.order) {
      const g = victoryGroup(s,p), members = g?.members || [p];
      const alive = members.filter(x => s.order.includes(x));
      if (alive[0] !== p) continue;
      const goals = members.filter(x => s.campaign.goals[x]);
      const epoch = alive.reduce((sum,x) => sum+s.epoch[x],0)/members.length;
      const cities = s.g.ids.filter(id => alive.includes(s.owner[id])).length;
      const strategic = keys.filter(id => alive.includes(s.owner[id])).length;
      const progress = goals.length ? goals.filter(x => s.goalResults[x] === '达成').length/goals.length : 0.5;
      const score = 0.4*epoch + 30*cities/s.g.ids.length + 20*strategic/Math.max(1,keys.length) + 10*progress;
      rows.push({ p, name:g?.name, members, epoch, cities, strategic, progress, score });
    }
    return rows.sort((a,b) => b.score-a.score);
  }

  function enforceAllianceEligibility(s) {
    if (groupVictory(s)) return;
    if (s.politics && s.order.some(p => s.epoch[p] <= 0)) return;
    postwar(s);
    const blocs = ensureBlocs(s);
    let changed = false;
    for (let i = blocs.length - 1; i >= 0; i--) {
      const b = blocs[i];
      const before = b.members.length;
      b.members = b.members.filter((p) => s.order.includes(p));
      if (b.members.length !== before) changed = true;
      if (b.members.length < 2) {
        blocs.splice(i, 1);
        changed = true;
        continue;
      }
      if (!b.members.includes(b.leader)) {
        b.leader = b.members[0];
        b.call = null;
        changed = true;
      }
    }
    const alive = s.order.filter((p) => s.players[p] && !s.players[p].out);
    enforceMarriageEligibility(s);
    const allSame = alive.length >= 2 && blocs.some((b) => alive.every((p) => !isBlocExternal(s, b, p)));
    if (allSame) {
      // 临时加入的盟友仍是独立竞争者，解盟时保留共同胜利的核心。
      for (const b of blocs.slice()) {
        const core = b.members.filter(p => victoryGroup(s,p)?.blocId === b.id);
        if (core.length < 2) blocs.splice(blocs.indexOf(b),1);
        else {
          b.members = core;
          if (!core.includes(b.leader)) b.leader = core[0];
          b.call = null;
        }
      }
      if (s.allianceOffer) s.allianceOffer = null;
      changed = true;
    }
    if (s.allianceOffer) {
      const o = s.allianceOffer;
      if (!s.order.includes(o.by) || !s.order.includes(o.to)) {
        s.allianceOffer = null;
        changed = true;
      }
    }
    if (changed) {
      bumpVer(s);
      addLog(s, allSame && blocs.length ? '共同胜利集团保留，临时盟友退出联盟。' : allSame ? '残局：所有存活方同属一个阵营（含附庸），联盟自动解散。' : '联盟成员不足，联盟自动解散。');
    }
    enforceVassalEligibility(s);
    enforceMarriageEligibility(s);
  }

  function newGame(graph, options) {
    options = options || {};
    const rules = options.rules || makeRules('v10');
    const active = (options.players || ['red', 'blue']).filter((p, i, a) => a.indexOf(p) === i && ALL_PLAYERS.includes(p));
    const requested = options.first && active.includes(options.first) ? options.first : null;
    const first = requested || (active.length > 2 ? active[0] : (Math.random() < 0.5 ? 'red' : 'blue'));
    const idx = active.indexOf(first);
    const order = active.slice(idx).concat(active.slice(0, idx));
    const s = {
      g: graph, rules, phase: 'pick', first, second: order[1] || null, last: order[order.length - 1], order, current: first, pickIdx: 0,
      round: 1, owner: {}, level: {}, supplied: {}, claimed: {}, siege: {}, builtRound: {}, attackedRound: {}, fac: {}, zoneCtl: {}, stratPending: {}, polGain: {},
      railDown: {}, customRails: {}, mobilized: {}, isolatedSince: {}, lootedRound: {},
      theaters: {}, theaterSeq: 0, theaterParalysis: {},
      players: {}, lead: { who: null, count: 0 }, winner: null, reason: '', log: [], events: [], stats: newStats(order),
      mustChoose: null, surrender: null, blocs: [], blocSeq: 0, allianceOffer: null,
      diploOffer: null, vassalOf: {}, protect: {}, pacts: [], peaceCooldown: {}, marriageUsed: {}, opinion: {},
      startOwned: null, startCapitals: null, epoch: null, storyOut: [], storyMeta: null,
      storyLossRound: {}, storyCapitalFallen: {}, storyKeyImmunity: {}, storySupplyExtra: null,
      storyCore: {}, storyScorch: {}, storyDominantWho: null, storyDominantStreak: 0, storyRoundChanges: null,
      _ver: 1, _cache: {},
    };
    for (const p of order) { s.players[p] = newPlayer(); s.zoneCtl[p] = []; s.stratPending[p] = 0; s.polGain[p] = 0; }
    for (const id of graph.ids) { s.owner[id] = null; s.level[id] = 0; s.supplied[id] = false; s.fac[id] = { com: 0, tr: 0, dir: null, ind: 0 }; }
    addLog(s, `对局开始：${PNAME[first]}先手。${PNAME[first]}先选择首都。`);
    return s;
  }
  // Historical modifiers are opt-in. Resolve names once so network games and AI use the same IDs.
  const eraWeights = {
    early: { '河南': 130, '河北': 125, '陕西': 120, '江苏': 90, '浙江': 85, '福建': 65, '广东': 55, '广西': 55, '云南': 55, '贵州': 55 },
    tang: { '河南': 125, '河北': 115, '陕西': 130, '江苏': 110, '浙江': 110, '福建': 80, '广东': 75, '广西': 70, '云南': 65, '贵州': 65 },
    late: { '河南': 110, '河北': 110, '江苏': 130, '浙江': 130, '广东': 110, '广西': 95, '云南': 85, '贵州': 80 },
  };
  function resolveCampaign(raw, byShort, colors, owners, missing) {
    if (!raw) return null;
    function region(name) {
      const id = byShort[name]?.id;
      if (!id || !owners[id]) missing.push('战局地区 ' + name);
      return id;
    }
    const c = { era: raw.era, reserves: {}, resistance: {}, goals: {}, political: {},
      exitAfter: { ...raw.exitAfter }, offensive: { ...raw.offensive }, austerity: { ...raw.austerity } };
    c.nonRivals = raw.nonRivals || [];
    c.ties = raw.ties || [];
    c.autonomous = raw.autonomous || [];
    c.loose = raw.loose || [];
    c.switchSide = raw.switchSide || {};
    c.rewards = raw.rewards || {};
    c.bases = (raw.bases || []).map(region);
    c.corridor = (raw.corridor || []).map(region);
    if (raw.relief) {
      const [patron, ally, enemy, ...cities] = raw.relief;
      c.relief = { patron, ally, enemy, cities: cities.map(region) };
    }
    const sides = [...c.nonRivals.flat(), ...c.autonomous, ...c.loose, ...Object.keys(c.rewards), ...Object.keys(c.switchSide), ...Object.values(c.switchSide), ...c.ties.flatMap(t => t.slice(0,2)), ...(raw.relief || []).slice(0,3)];
    for (const p of sides) if (!colors.includes(p)) missing.push('外交势力 ' + p);
    if (raw.era && !eraWeights[raw.era]) missing.push('时代 ' + raw.era);
    for (const group of ['goals','political','resistance','offensive','austerity','exitAfter']) {
      for (const p of Object.keys(raw[group] || {})) if (!colors.includes(p)) missing.push('战局势力 ' + p);
    }
    for (const [name, rounds] of Object.entries(raw.reserves || {})) c.reserves[region(name)] = rounds;
    for (const [p, names] of Object.entries(raw.resistance || {})) for (const name of names) c.resistance[region(name)] = p;
    for (const [p, name] of Object.entries(raw.political || {})) c.political[p] = region(name);
    for (const [p, [name, round, extra]] of Object.entries(raw.goals || {})) {
      const id = region(name);
      if (owners[id] !== p) missing.push('目标归属 ' + name);
      c.goals[p] = { id, round, second: typeof extra === 'string' ? region(extra) : null, count: typeof extra === 'number' ? extra : 0 };
    }
    return c;
  }
  function resolveStoryScenario(data, scenario) {
    const byShort = {}; for (const r of data.regions) byShort[r.short] = r;
    const aliases = scenario.aliases || {};
    const expand = (name) => {
      const a = aliases[name];
      if (Array.isArray(a)) return a;
      if (typeof a === 'string') return [a];
      return [name];
    };
    const owners = {}; const conflicts = []; const missing = [];
    const colors = [];
    const factionColors = scenario.factions.map((f) => f.color);
    const turnOrder = (scenario.turnOrder || factionColors).filter((c) => factionColors.includes(c));
    for (const c of factionColors) if (!turnOrder.includes(c)) turnOrder.push(c);
    for (const f of scenario.factions) {
      const names = (f.regions || []).concat(f.links || []);
      for (const name of names) {
        for (const short of expand(name)) {
          const r = byShort[short];
          if (!r) { missing.push(name + '→' + short); continue; }
          if (owners[r.id] && owners[r.id] !== f.color) {
            conflicts.push({ id: r.id, short, first: owners[r.id], other: f.color, name });
            continue;
          }
          owners[r.id] = f.color;
        }
      }
    }
    const capitals = {};
    const capitalChains = {};
    const noCapitalFactions = [];
    for (const f of scenario.factions) {
      if (Array.isArray(f.capitalChain) && f.capitalChain.length) {
        const list = [];
        for (const name of f.capitalChain) {
          const r = byShort[name];
          if (r) list.push(r.id); else missing.push('迁都:' + name);
        }
        if (list.length) capitalChains[f.color] = list;
      }
      if (f.noCapital) { noCapitalFactions.push(f.color); continue; }
      const r = byShort[f.capital];
      if (r && owners[r.id] === f.color) capitals[f.color] = r.id;
      else missing.push('首都:' + f.capital);
    }
    noCapitalFactions.sort((a, b) => turnOrder.indexOf(a) - turnOrder.indexOf(b));
    const frontForts = [];
    for (const name of (scenario.frontForts || [])) {
      const r = byShort[name];
      if (r) frontForts.push(r.id); else missing.push('边塞:' + name);
    }
    const supplyLinks = [];
    for (const pair of (scenario.supplyLinks || [])) {
      const a = byShort[pair[0]], b = byShort[pair[1]];
      if (a && b) supplyLinks.push([a.id, b.id]); else missing.push('补给线:' + pair.join('-'));
    }
    const blocs = [];
    for (const b of (scenario.blocs || [])) {
      const members = (b.members || []).filter((c) => turnOrder.includes(c));
      if (members.length < 2) continue;
      const leader = members.includes(b.leader) ? b.leader : members[0];
      blocs.push({ ...b, leader, members, locked: !!b.locked });
    }
    const vassals = [];
    for (const v of (scenario.vassals || [])) {
      if (!v || !v.vassal || !v.suzerain || v.vassal === v.suzerain) continue;
      if (turnOrder.includes(v.vassal) && turnOrder.includes(v.suzerain)) {
        vassals.push({ vassal: v.vassal, suzerain: v.suzerain });
      }
    }
    const grudges = [];
    for (const pair of (scenario.grudges || [])) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const [a, b, val] = pair;
      if (!a || !b || a === b) continue;
      if (turnOrder.includes(a) && turnOrder.includes(b)) grudges.push([a, b, val || 10]);
    }
    // 预设同盟或宗藩视为同一阵营，自动交错行动顺序，避免同一阵营连续行动造成过强先手滚雪球
    let finalOrder = turnOrder;
    if (blocs.length || vassals.length) {
      const parent = {};
      for (const c of turnOrder) parent[c] = c;
      const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };
      for (const b of blocs) for (let i = 1; i < b.members.length; i++) unite(b.members[0], b.members[i]);
      for (const v of vassals) unite(v.suzerain, v.vassal);
      const groups = new Map();
      for (const c of turnOrder) {
        const g = find(c);
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(c);
      }
      const orderIdx = Object.fromEntries(turnOrder.map((c, i) => [c, i]));
      const interleaved = [];
      let prevGroup = null;
      while (interleaved.length < turnOrder.length) {
        const active = [...groups.entries()].filter(([, arr]) => arr.length > 0);
        let pool = active.filter(([g]) => g !== prevGroup);
        if (!pool.length) pool = active;
        if (interleaved.length === 0) {
          const firstG = find(turnOrder[0]);
          const hit = pool.find(([g]) => g === firstG);
          if (hit) pool = [hit];
        } else {
          // 优先从剩余人数最多的非同阵营中取人；同人数时按原顺位先后
          pool.sort((a, b) => (b[1].length - a[1].length) || (orderIdx[a[1][0]] - orderIdx[b[1][0]]));
        }
        const [chosenG, arr] = pool[0];
        interleaved.push(arr.shift());
        prevGroup = chosenG;
      }
      finalOrder = interleaved;
    }
    noCapitalFactions.sort((a, b) => finalOrder.indexOf(a) - finalOrder.indexOf(b));
    for (const c of finalOrder) colors.push(c);
    const orderedFactions = finalOrder.map((c) => {
      const f = scenario.factions.find((x) => x.color === c);
      return { color: f.color, name: f.name };
    });
    return {
      id: scenario.id, name: scenario.name || scenario.id, title: scenario.title || scenario.name || scenario.id,
      description: scenario.description || '', colors, owners, capitals, capitalChains, conflicts, missing, noCapitalFactions,
      factions: orderedFactions,
      campaign: resolveCampaign(scenario.campaign, byShort, colors, owners, missing),
      frontForts,
      supplyLinks,
      blocs,
      vassals,
      grudges,
      noMarriage: !!scenario.noMarriage,
      roundLimit: scenario.roundLimit || 0,
    };
  }
  function newStoryGame(graph, options) {
    options = options || {};
    const s = newGame(graph, options);
    const story = options.story || {};
    s.rules.story = true;
    s.rules.storyVariant = s.rules.storyVariant || 'v1';
    s.rules.attackOnce = false; // 剧情模式允许每回合多次进攻；标准模式仍按规则版本执行。
    s.rules.cityIncomeCap = s.rules.storyCityIncomeCap ?? 99;
    s.rules.cityOutputCap = s.rules.storyCityOutputCap ?? 12;
    s.rules.goldCap = s.rules.storyGoldCap ?? 40;
    s.startOwned = Object.assign({}, story.owners || {});
    const activeSet = new Set(s.order);
    for (const id of Object.keys(s.startOwned)) if (!activeSet.has(s.startOwned[id])) delete s.startOwned[id];
    s.startCapitals = Object.assign({}, story.capitals || {});
    s.storyCapitalChains = {};
    for (const [k, arr] of Object.entries(story.capitalChains || {})) s.storyCapitalChains[k] = arr.slice();
    s.epoch = {};
    for (const p of s.order) s.epoch[p] = s.rules.storyStart ?? 100;
    s.storyOut = [];
    s.storyLossRound = {}; s.storyCapitalFallen = {}; s.storyKeyImmunity = {};
    s.storyCore = {}; s.storyScorch = {}; s.storyDominantWho = null; s.storyDominantStreak = 0;
    s.storyRoundChanges = null;
    s.storyFreshCapture = {}; s.storyFlipCount = {};
    s.storyFinalDuel = false; s.storyLateExhaust = false;
    s.campaign = copyCampaign(story.campaign);
    s.outposts = {};
    s.reserveUntil = { ...s.campaign?.reserves };
    s.goalResults = {};
    s.storySupplyExtra = {};
    for (const pair of (story.supplyLinks || [])) {
      const a = pair[0], b = pair[1];
      if (!a || !b) continue;
      (s.storySupplyExtra[a] || (s.storySupplyExtra[a] = [])).push(b);
      (s.storySupplyExtra[b] || (s.storySupplyExtra[b] = [])).push(a);
    }
    s.storyMeta = {
      id: story.id || '', name: story.name || story.id || '剧情', title: story.title || story.name || '剧情',
      noMarriage: !!story.noMarriage,
      factions: (story.factions || []).map((f) => ({ color: f.color, name: f.name }))
    };
    for (const id of s.g.ids) {
      const o = s.startOwned[id];
      if (o) { s.owner[id] = o; s.claimed[id] = true; }
    }
    const noCap = new Set(story.noCapitalFactions || []);
    for (const p of s.order) {
      const cap = s.startCapitals[p];
      if (cap && s.owner[cap] === p) { s.players[p].capital = cap; s.level[cap] = s.rules.capitalLevel; }
      else if (noCap.has(p)) { s.players[p].pendingCapital = true; s.players[p].initialCapital = true; }
    }
    for (const id of Object.keys(s.reserveUntil)) {
      if (s.owner[id]) s.level[id] = Math.max(s.level[id], 1);
    }
    if (s.rules.storyVariant === 'a' || s.campaign) {
      for (const id of (story.frontForts || [])) {
        if (s.g.idSet.has(id) && s.owner[id]) s.level[id] = Math.max(s.level[id], 1);
      }
    }
    if (Array.isArray(story.blocs) && story.blocs.length) {
      s.blocs = []; s.blocSeq = 0;
      for (const b of story.blocs) {
        const members = (b.members || []).filter((p, i, a) => activeSet.has(p) && a.indexOf(p) === i);
        if (members.length < 2) continue;
        const leader = members.includes(b.leader) ? b.leader : members[0];
        s.blocs.push({ id: 'b' + (++s.blocSeq), leader, members, foundedRound: 1, lastCallRound: null, call: null, locked: !!b.locked });
      }
    }
    if (Array.isArray(story.vassals) && story.vassals.length) {
      s.vassalOf = {};
      for (const v of story.vassals) {
        if (!v || !activeSet.has(v.vassal) || !activeSet.has(v.suzerain) || v.vassal === v.suzerain) continue;
        if (findBloc(s, v.vassal)) continue;
        s.vassalOf[v.vassal] = v.suzerain;
      }
    }
    if (Array.isArray(story.grudges) && story.grudges.length && !s.foreign) {
      for (const pair of story.grudges) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const [a, b, val] = pair;
        if (!activeSet.has(a) || !activeSet.has(b) || a === b) continue;
        shift(s, a, b, -8 * (val || 10));
      }
    }
    initForeign(s,story);
    initPolitics(s,story);
    s.pickIdx = s.order.length;
    startPlay(s);
    for (const p of s.order) {
      s.players[p].controlled = provinceControl(s, p);
      s.players[p].gold = s.rules.goldCap;
    }
    s.log = s.log.filter((l) => !/先选择首都/.test(l.text));
    addLog(s, `剧本「${s.storyMeta.name}」开始：${s.order.map((p) => PNAME[p]).join('、')}，世祚 100；世祚归零者出局。`);
    return s;
  }
  function newStats(order) {
    const one = () => ({ expand: 0, attack: 0, attackWin: 0, build: 0, scout: 0, idle: 0, industry: 0, rail: 0, railDecisive: 0, railDamage: 0, railRepair: 0, railDiscount: 0,
      industryCost: 0, industryDiscountSaved: 0, industrySiegeResisted: 0, industryThreshold3: 0, industryThreshold5: 0, mobilize: 0, mobilizedBlocked: 0, supplyCut: 0, isolatedCaptured: 0, isolationPenaltyDamage: 0, persistentIsolationRounds: 0, marketPairRounds: 0, marketMobUsed: 0, commerceBuilt: 0, industryLoot: 0, industryLootGold: 0, rarePierce: 0 });
    const out = {}; for (const p of (order || ['red', 'blue'])) out[p] = one(); return out;
  }

  function copyCampaign(c) {
    return c ? {...c, offensive:{...c.offensive}, austerity:{...c.austerity}} : null;
  }
  function clone(s) {
    const players = {}, zoneCtl = {}, stratPending = {}, polGain = {};
    for (const p of s.order) { players[p] = clonePlayer(s.players[p]); zoneCtl[p] = s.zoneCtl[p].slice(); stratPending[p] = s.stratPending[p]; polGain[p] = s.polGain[p]; }
    return Object.assign({}, s, {
      politics: s.politics ? { groups:s.politics.groups.map(g => ({...g,members:g.members.slice()})),
        merit:cloneFac(s.politics.merit), seen:{...s.politics.seen}, ended:{...s.politics.ended},
        surrendered:{...s.politics.surrendered} } : null,
      foreign: s.foreign ? { ...cloneFac(s.foreign), orders: cloneFac(s.foreign.orders) } : null,
      outposts: cloneFac(s.outposts || {}), reserveUntil: { ...s.reserveUntil }, goalResults: { ...s.goalResults },
      owner: Object.assign({}, s.owner), level: Object.assign({}, s.level), supplied: Object.assign({}, s.supplied),
      claimed: Object.assign({}, s.claimed), siege: cloneFac(s.siege), builtRound: Object.assign({}, s.builtRound),
      attackedRound: Object.assign({}, s.attackedRound), fac: cloneFac(s.fac), zoneCtl, stratPending, polGain,
      railDown: Object.assign({}, s.railDown),
      customRails: cloneFac(s.customRails || {}),
      theaters: Object.fromEntries(Object.entries(s.theaters || {}).map(([k, arr]) => [k, (arr || []).map((t) => Object.assign({}, t))])),
      theaterSeq: s.theaterSeq || 0,
      theaterParalysis: Object.fromEntries(Object.entries(s.theaterParalysis || {}).map(([k, arr]) => [k, (arr || []).map((r) => ({ ...r, cities: (r.cities || []).slice() }))])),
      mobilized: Object.assign({}, s.mobilized),
      isolatedSince: Object.assign({}, s.isolatedSince),
      lootedRound: Object.assign({}, s.lootedRound),
      players, lead: Object.assign({}, s.lead), log: [], events: [], stats: newStats(s.order), _noLog: true, _ver: 1, _cache: {},
      alliances: undefined,
      blocs: ensureBlocs(s).map((b) => ({
        ...b,
        members: b.members.slice(),
        call: b.call ? { ...b.call } : null
      })),
      blocSeq: s.blocSeq || 0,
      allianceOffer: s.allianceOffer ? Object.assign({}, s.allianceOffer) : null,
      diploOffer: s.diploOffer ? Object.assign({}, s.diploOffer) : null,
      vassalOf: Object.assign({}, s.vassalOf || {}),
      protect: Object.fromEntries(Object.entries(s.protect || {}).map(([k, v]) => [k, typeof v === 'object' && v ? Object.assign({}, v) : v])),
      pacts: (s.pacts || []).map((x) => Object.assign({}, x)),
      peaceCooldown: Object.assign({}, s.peaceCooldown || {}),
      opinion: Object.assign({}, s.opinion || {}),
      marriageUsed: Object.assign({}, s.marriageUsed || {}),
      surrender: s.surrender ? { by: s.surrender.by, votes: Object.assign({}, s.surrender.votes) } : null,
      startOwned: s.startOwned ? Object.assign({}, s.startOwned) : null,
      startCapitals: s.startCapitals ? Object.assign({}, s.startCapitals) : null,
      epoch: s.epoch ? Object.assign({}, s.epoch) : null,
      storyOut: s.storyOut ? s.storyOut.slice() : [],
      storyMeta: s.storyMeta ? Object.assign({}, s.storyMeta) : null,
      storyLossRound: Object.assign({}, s.storyLossRound || {}),
      storyCapitalFallen: Object.assign({}, s.storyCapitalFallen || {}),
      storyKeyImmunity: Object.assign({}, s.storyKeyImmunity || {}),
      storyCore: cloneFac(s.storyCore || {}),
      campaign: copyCampaign(s.campaign),
      storyScorch: cloneFac(s.storyScorch || {}),
      storyRoundChanges: s.storyRoundChanges ? {
        round: s.storyRoundChanges.round,
        lost: Object.assign({}, s.storyRoundChanges.lost || {}),
        gained: Object.assign({}, s.storyRoundChanges.gained || {})
      } : null,
      storyFreshCapture: Object.assign({}, s.storyFreshCapture || {}),
      storyFlipCount: Object.assign({}, s.storyFlipCount || {}),
      storySupplyExtra: s.storySupplyExtra ? Object.fromEntries(Object.entries(s.storySupplyExtra).map(([k, v]) => [k, v.slice()])) : null,
      storyCapitalChains: s.storyCapitalChains ? Object.fromEntries(Object.entries(s.storyCapitalChains).map(([k, v]) => [k, v.slice()])) : null,
    });
  }
  function cloneFac(f) { const o = {}; for (const k in f) o[k] = Object.assign({}, f[k]); return o; }
  function clonePlayer(p) { return Object.assign({}, p, { seen: Object.assign({}, p.seen), controlled: p.controlled.slice() }); }

  function addLog(s, text, only) {
    if (s._noLog) return;
    s.log.push({ round: s.round, text, only: only || null });
  }

  // ------------------------------------------------------------------ 查询
  const info = (s, id) => s.g.R[id];
  function ownedIds(s, p) { const out = []; for (const id of s.g.ids) if (s.owner[id] === p) out.push(id); return out; }
  function territory(s, p) { let n = 0; for (const id of s.g.ids) if (s.owner[id] === p) n++; return n; }
  function total(s, p) { return territory(s, p) + s.players[p].s2 + s.players[p].s3; }
  function scoreParts(s, p) { return { s1: territory(s, p), s2: s.players[p].s2, s3: s.players[p].s3, total: total(s, p) }; }

  function bumpVer(s) { s._ver = (s._ver || 0) + 1; s._cache = {}; }
  function resistanceAt(s, id) {
    const p = s.foreign?.extraBases[id] || s.campaign?.resistance[id], o = s.owner[id];
    return p && o && s.order.includes(p) && areLockedRivals(s, p, o) ? p : null;
  }
  function recomputeSupply(s) {
    bumpVer(s);
    for (const id of s.g.ids) s.supplied[id] = false;
    for (const p of s.order) {
      const cap = s.players[p].capital;
      if (!cap || s.owner[cap] !== p) { // 迁都中：宽限期内视为补给正常
        for (const id of s.g.ids) if (s.owner[id] === p) s.supplied[id] = true;
        continue;
      }
      // A besieged capital has no hinterland until a friendly adjacent route opens.
      if (s.reserveUntil?.[cap] && s.startOwned[cap] === p &&
          !s.g.nb[cap].some(n => s.owner[n] === p || (s.owner[n] && passage(s, p, s.owner[n])))) continue;
      const q = [cap]; s.supplied[cap] = true;
      const seen = new Set([cap]);
      while (q.length) {
        const c = q.pop();
        const extra = s.storySupplyExtra && s.storySupplyExtra[c];
        const nbs = extra ? s.g.nb[c].concat(extra) : s.g.nb[c];
        for (const n of nbs) {
          if (seen.has(n)) continue;
          const no = s.owner[n];
          if (!(no === p || passage(s, p, no) || activePact(s, p, no, 'marriage') || (vassalOf(s, p) === no && bond(s, p) === '直属'))) continue;
          seen.add(n);
          if (no === p) s.supplied[n] = true;
          q.push(n);
        }
      }
    }
    // 同共赢集团补给互通：贴近同集团已补给友军的己方领土可借友军后勤补给（并向己方相连领土传导）
    if (s.politics) {
      let changed = true;
      while (changed) {
        changed = false;
        for (const id of s.g.ids) {
          const p = s.owner[id];
          if (!p || s.supplied[id] || !victoryGroup(s, p)) continue;
          const extra = s.storySupplyExtra && s.storySupplyExtra[id];
          const nbs = extra ? s.g.nb[id].concat(extra) : s.g.nb[id];
          if (nbs.some((n) => s.supplied[n] && (s.owner[n] === p || sameGroup(s, p, s.owner[n])))) {
            s.supplied[id] = true;
            changed = true;
          }
        }
      }
    }
    // Local stores feed only their own garrison, never neighbouring pockets.
    for (const id of Object.keys(s.reserveUntil || {})) {
      if (!s.owner[id] || s.owner[id] !== s.startOwned[id]) delete s.reserveUntil[id];
      else if (!s.supplied[id] && s.round <= s.reserveUntil[id]) s.supplied[id] = true;
    }
    for (const [id, post] of Object.entries(s.outposts || {})) {
      if (s.owner[id] !== post.by || s.round > post.until || s.supplied[id]) delete s.outposts[id];
      else s.supplied[id] = true;
    }
    // V4.0 战区司令部次级补给源：司令部与首都断连后，最多为己方相连的本战区城市维持 theaterSupplyRounds（3）回合补给
    if (s.rules.theaters && s.theaters) {
      const holdRounds = s.rules.theaterSupplyRounds ?? 3;
      for (const p of s.order) {
        const list = playerTheaters(s, p);
        if (!list.length) continue;
        const asgn = theaterAssignments(s, p);
        for (const t of list) {
          if (s.supplied[t.hq]) {
            t.supplyCutRound = null;
            continue;
          }
          if (t.supplyCutRound == null) t.supplyCutRound = s.round;
          const elapsed = s.round - t.supplyCutRound;
          if (elapsed >= holdRounds) continue;
          const memSet = new Set(asgn.members[t.id] || [t.hq]);
          const q = [t.hq];
          const seen = new Set([t.hq]);
          s.supplied[t.hq] = true;
          while (q.length) {
            const c = q.shift();
            const extra = s.storySupplyExtra && s.storySupplyExtra[c];
            const nbs = extra ? s.g.nb[c].concat(extra) : s.g.nb[c];
            for (const n of nbs) {
              if (seen.has(n) || s.owner[n] !== p || !memSet.has(n)) continue;
              seen.add(n);
              s.supplied[n] = true;
              q.push(n);
            }
          }
        }
      }
    }
    // 记录/清理孤立起始；持续状态只在完整回合后升级
    s.isolatedSince = s.isolatedSince || {};
    for (const id of s.g.ids) {
      const o = s.owner[id];
      if (!o) { delete s.isolatedSince[id]; continue; }
      if (s.supplied[id]) { delete s.isolatedSince[id]; continue; }
      const rec = s.isolatedSince[id];
      if (!rec || rec.player !== o) {
        s.isolatedSince[id] = { player: o, round: s.round };
        if (s.stats && s.stats[o]) s.stats[o].supplyCut++;
      }
    }
  }
  function isPersistentIsolation(s, id) {
    const rec = s.isolatedSince && s.isolatedSince[id];
    return !!(rec && s.owner[id] === rec.player && !s.supplied[id] && s.round > rec.round);
  }
  function isolationRounds(s, id) {
    const rec = s.isolatedSince && s.isolatedSince[id];
    if (!rec || s.owner[id] !== rec.player || s.supplied[id]) return 0;
    return s.round - rec.round + 1;
  }
  function supplyInfo(s, id) {
    const o = s.owner[id];
    const rec = s.isolatedSince && s.isolatedSince[id];
    const rounds = isolationRounds(s, id);
    const seaNeighbor = !!(o && s.g.sea[id] && s.g.sea[id].some((n) => s.owner[n] === o && s.supplied[n]));
    const latePenalty = !s.supplied[id] && rounds >= (s.rules.isolationLateFrom || 5) && s.rules.isolationLatePenalty ? s.rules.isolationLatePenalty : 0;
    return {
      owner: o,
      supplied: !!s.supplied[id],
      sinceRound: rec ? rec.round : null,
      rounds,
      persistent: isPersistentIsolation(s, id),
      isolatedPenalty: !s.supplied[id] && s.rules.isolatedDefensePenalty ? s.rules.isolatedDefensePenalty : 0,
      persistentPenalty: isPersistentIsolation(s, id) && s.rules.isolatedPersistentPenalty ? s.rules.isolatedPersistentPenalty : 0,
      latePenalty,
      seaNeighbor,
      capital: o ? s.players[o].capital : null,
    };
  }

  // ------------------------------------------------------------------ V4.0 战区指挥系统
  function theaterCap(s, p) {
    if (!s.rules.theaters || !p || !s.players[p]) return 0;
    const n = territory(s, p);
    const th = s.rules.theaterThresholds || [1, 15, 35, 60, 90];
    let cap = 0;
    for (const need of th) if (n >= need) cap++;
    return Math.min(s.rules.theaterMax ?? 5, cap);
  }
  function playerTheaters(s, p) {
    if (!s.rules.theaters || !p || !s.theaters || !s.theaters[p]) return [];
    return s.theaters[p].filter((t) => t && s.owner[t.hq] === p);
  }
  function theaterByHq(s, p, hqId) {
    return playerTheaters(s, p).find((t) => t.hq === hqId) || null;
  }
  function isCityParalyzed(s, p, id) {
    if (!s.rules.theaters || !p || !id || !s.theaterParalysis || !s.theaterParalysis[p]) return null;
    for (const rec of s.theaterParalysis[p]) {
      if (rec && rec.until >= s.round && rec.cities && rec.cities.includes(id)) return rec;
    }
    return null;
  }
  /** 有限指挥半径自动吸附：从所有己方战区司令部同时出发做加权最短路（完好铁路权重 1，普通陆路/海运权重 2，上限 theaterRadius=6；超出半径或断连飞地归为战区外） */
  function theaterAssignments(s, p) {
    const empty = { byCity: {}, members: {} };
    if (!s.rules.theaters || !p) return empty;
    const list = playerTheaters(s, p);
    if (!list.length) return empty;
    const ck = 'th:' + p + ':' + s._ver;
    if (s._cache && s._cache[ck]) return s._cache[ck];
    const maxDist = s.rules.theaterRadius ?? 6;
    const byCity = {};
    const members = {};
    const dist = {};
    const buckets = Array.from({ length: maxDist + 2 }, () => []);
    let remaining = 0;
    for (const t of list) {
      members[t.id] = [];
      byCity[t.hq] = t;
      dist[t.hq] = 0;
      buckets[0].push({ id: t.hq, d: 0, t });
      remaining++;
    }
    let curD = 0;
    while (remaining > 0) {
      while (curD <= maxDist && !buckets[curD].length) curD++;
      if (curD > maxDist) break;
      const item = buckets[curD].pop();
      remaining--;
      if (item.d > dist[item.id]) continue;
      if (item.d >= maxDist) continue;
      const u = item.id;
      const t = item.t;
      const railSet = new Set(railNeighbors(s, u).filter((x) => s.owner[x] === p && !railDamaged(s, u, x)));
      for (const n of s.g.nb[u]) {
        if (s.owner[n] !== p) continue;
        const w = railSet.has(n) ? 1 : 2;
        const nd = item.d + w;
        if (nd > maxDist) continue;
        if (dist[n] === undefined || nd < dist[n]) {
          dist[n] = nd;
          byCity[n] = t;
          buckets[nd].push({ id: n, d: nd, t });
          remaining++;
        }
      }
    }
    for (const id of s.g.ids) {
      if (s.owner[id] !== p) continue;
      const t = byCity[id];
      if (t) members[t.id].push(id);
    }
    const out = { byCity, members };
    if (s._cache) s._cache[ck] = out;
    return out;
  }
  function theaterOfCity(s, p, id) {
    if (!s.rules.theaters || !p || !id || s.owner[id] !== p) return null;
    if (isCityParalyzed(s, p, id)) return null;
    return theaterAssignments(s, p).byCity[id] || null;
  }
  function theaterAttackContext(s, p, targetId) {
    const res = { blockedByDefense: false, offense: false, mobile: false, paralyzed: false };
    if (!s.rules.theaters || !p || !targetId) return res;
    const ownSources = s.g.nb[targetId].filter((n) => s.owner[n] === p && s.supplied[n] && !(s.rules.story && s.storyFreshCapture && s.storyFreshCapture[n] === s.round));
    if (!ownSources.length) return res;
    let nonDefense = 0, defenseOnly = 0, paraCount = 0;
    for (const n of ownSources) {
      if (isCityParalyzed(s, p, n)) { paraCount++; nonDefense++; continue; }
      const th = theaterOfCity(s, p, n);
      if (th && th.posture === 'defense') { defenseOnly++; continue; }
      nonDefense++;
      if (th && th.posture === 'offense') res.offense = true;
      if (th && th.posture === 'mobile') res.mobile = true;
    }
    const hasAltSource = resistanceAt(s, targetId) === p || (s.foreign && march(s, p, targetId) > 0);
    if (defenseOnly > 0 && nonDefense === 0 && !hasAltSource) res.blockedByDefense = true;
    if (paraCount === ownSources.length && !hasAltSource) res.paralyzed = true;
    return res;
  }
  function theaterExpandMobile(s, p, targetId) {
    if (!s.rules.theaters || !p || !targetId || s.owner[targetId]) return false;
    return s.g.nb[targetId].some((n) => {
      if (s.owner[n] !== p || !s.supplied[n]) return false;
      const th = theaterOfCity(s, p, n);
      return !!(th && th.posture === 'mobile');
    });
  }
  function theaterCanBuildAt(s, p, id) {
    if (!s.rules.theaters) return '当前规则版本未启用战区系统（需 V4.0）';
    if (s.owner[id] !== p) return '只能在己方城市设立战区司令部';
    if (!s.supplied[id]) return '孤立地区不能设立战区司令部';
    const list = playerTheaters(s, p);
    const cap = theaterCap(s, p);
    if (list.length >= cap) return `战区编制已满（当前 ${list.length}/${cap}，扩地可解锁更多编制）`;
    if (list.some((t) => t.hq === id)) return '该城已是战区司令部';
    for (const t of list) {
      if (distance(s.g, id, t.hq, 1) < 2) return `与现有「${t.name}」司令部距离过近（需至少间隔 2 跳）`;
    }
    const r = info(s, id);
    const isMajor = (s.players[p] && s.players[p].capital === id) || r.provCap || r.hub || r.tier <= 2;
    if (!isMajor) {
      const hasAnyMajor = ownedIds(s, p).some((cid) => {
        if (!s.supplied[cid] || list.some((t) => t.hq === cid || distance(s.g, cid, t.hq, 1) < 2)) return false;
        const cr = info(s, cid);
        return (s.players[p] && s.players[p].capital === cid) || cr.provCap || cr.hub || cr.tier <= 2;
      });
      if (hasAnyMajor) return '司令部须设在首都、省会、枢纽或 T1～T2 核心城市';
    }
    return null;
  }
  function theaterIncomeDelta(s, p) {
    if (!s.rules.theaters || !p) return { upkeep: 0, surplus: 0, net: 0 };
    const list = playerTheaters(s, p);
    if (!list.length) return { upkeep: 0, surplus: 0, net: 0 };
    const asgn = theaterAssignments(s, p);
    let upkeep = 0, surplus = 0;
    for (const t of list) {
      if (isCityParalyzed(s, p, t.hq)) continue;
      if (t.posture === 'offense') upkeep += (s.rules.theaterOffenseUpkeep ?? 2);
      else if (t.posture === 'mobile') upkeep += (s.rules.theaterMobileUpkeep ?? 1);
      else if (t.posture === 'logistics') {
        const supCnt = (asgn.members[t.id] || []).filter((cid) => s.supplied[cid] && !isCityParalyzed(s, p, cid)).length;
        if (supCnt >= 3) surplus += (s.rules.theaterLogisticsSurplus ?? 2);
      }
    }
    return { upkeep, surplus, net: surplus - upkeep };
  }
  function decapitateTheater(s, defender, id, attacker) {
    if (!s.rules.theaters || !defender || !s.theaters || !s.theaters[defender]) return null;
    const idx = s.theaters[defender].findIndex((t) => t && t.hq === id);
    if (idx < 0) return null;
    const t = s.theaters[defender][idx];
    const asgn = theaterAssignments(s, defender);
    const affected = (asgn.members[t.id] || []).filter((cid) => cid !== id && s.owner[cid] === defender);
    s.theaters[defender].splice(idx, 1);
    const rounds = s.rules.theaterParalyzeRounds ?? 2;
    s.theaterParalysis ||= {};
    s.theaterParalysis[defender] ||= [];
    s.theaterParalysis[defender].push({ until: s.round + rounds, cities: affected, hqName: info(s, id).short, theaterName: t.name });
    addLog(s, `⚡ 战区斩首！${PNAME[attacker]}攻陷${PNAME[defender]}「${t.name}」司令部（${info(s, id).short}），原辖区 ${affected.length} 城陷入 ${rounds} 回合指挥瘫痪（战区加成失效、交通支援 −1）！`);
    return t;
  }

  function supportCount(s, target, player, cap) {
    let n = 0;
    for (const nbId of s.g.nb[target]) if (s.owner[nbId] === player && s.supplied[nbId]) n++;
    return Math.min(n, cap || s.rules.supportCap);
  }
  function terrainBonus(s, id) { return s.rules.terrain[info(s, id).terrain] || 0; }

  /** 玩家 viewer 对 id 的已知防御等级。自己的地区完全已知；敌方地区取决于侦察或💎稀土自动破雾（1-2 座 1 跳，3+ 座 2 跳）。 */
  function rareRevealAt(s, viewer, id) {
    if (!s.rules.resources || !s.rules.city || !viewer || !s.players[viewer]) return false;
    const o = s.owner[id];
    if (!o || o === viewer) return false;
    const range = resourceEffects(s, viewer).rareRevealRange;
    if (!range) return false;
    for (const n1 of (s.g.nb[id] || [])) {
      if (s.owner[n1] === viewer && s.supplied[n1]) return true;
      if (range >= 2) {
        for (const n2 of (s.g.nb[n1] || [])) if (s.owner[n2] === viewer && s.supplied[n2]) return true;
      }
    }
    return false;
  }
  function knownLevel(s, viewer, id) {
    if (!viewer || s.owner[id] === viewer) return { level: s.level[id], exact: true, round: s.round };
    if (rareRevealAt(s, viewer, id)) return { level: s.level[id], exact: true, round: s.round, known: true, autoReveal: true };
    const rec = s.players[viewer].seen[id];
    if (rec) return { level: rec.level, exact: rec.round >= s.round, stale: rec.round < s.round, round: rec.round, known: true };
    const guess = s.order.some((o) => o !== viewer && s.players[o].capital === id) ? (s.rules.city ? 1 : s.rules.capitalLevel) : 0;
    return { level: guess, exact: false, round: null, known: false };
  }

  // ---- V2.0 城市特色：属性、支援、天然防御、经济产出
  const hasTrait = (s, id, t) => info(s, id).traits.indexOf(t) >= 0;
  function effD(s, id) { const r = info(s, id); return Math.min(5, r.attr.D + (s.fac[id].dir === 'defense' ? 1 : 0)); }
  function naturalDef(s, id) { return Math.min(2, Math.floor(effD(s, id) / 2)); }
  function effE(s, id) { return Math.min(5, info(s, id).attr.E + (s.fac[id].dir === 'econ' ? 1 : 0)); }
  function tBase(t) { return t <= 1 ? 0 : t <= 3 ? 1 : 2; }
  function hubAura(s, id, p) {
    for (const n of s.g.land[id]) if (s.owner[n] === p && s.supplied[n] && (hasTrait(s, n, 'hub') || (s.rules.rail && (s.fac[n].tr || 0) >= 2))) return 1;
    return 0;
  }
  /** 己方补给正常地区可提供的邻接支援（0~2） */
  function supAbility(s, id) {
    const p = s.owner[id]; if (!p || !s.supplied[id]) return 0;
    const f = s.fac[id];
    const ability = Math.min(2, tBase(info(s, id).attr.T) + f.tr + (f.dir === 'transport' ? 1 : 0) + (hasTrait(s, id, 'hub') ? 1 : 0) + hubAura(s, id, p));
    return resistanceAt(s, id) ? Math.max(0, ability - 1) : ability;
  }
  function cityOutput(s, id) {
    if (!s.supplied[id]) return 0;
    if (s.storyScorch && s.storyScorch[id]) return 0;
    const r = info(s, id); const f = s.fac[id];
    const base = Math.floor((effE(s, id) + 1) / 2);
    return (s.rules.economyCap ? Math.min(2, base) : base) + (f.com ? 1 + (r.attr.P >= 4 ? 1 : 0) : 0);
  }
  /** 己方补给正常地区可提供的邻接支援：邻接数量提供基础，最强交通节点提供加成，合计 0~3 */
  function cityTSupport(s, target, player) {
    let n = 0, traffic = 0;
    const targetOwner = s.owner[target];
    const allowAlly = targetOwner !== player && (!targetOwner || !isAllied(s, player, targetOwner));
    for (const nb of s.g.land[target]) {
      const no = s.owner[nb];
      if (!no || !s.supplied[nb]) continue;
      if (no === player || (allowAlly && joint(s, player, no) && (!s.foreign || staging(s,player)[nb] > 0))) {
        n++; traffic = Math.max(traffic, supAbility(s, nb));
      }
    }
    const base = Math.min(2, Math.floor(n / 2));
    return Math.min(3, base + traffic);
  }
  /** V2.2：工业只降低军事/交通设施金币成本，不产生金币、不减少 AP */
  function industryCap(s, id) {
    const t = info(s, id).tier;
    return t >= 3 ? 3 : t === 2 ? 2 : 1;
  }
  function effI(s, id) { return Math.min(5, (info(s, id).attr.I || 0) + ((s.fac[id] && s.fac[id].ind) || 0)); }
  function industryBonus(s, id, type) {
    if (!s.rules.industry || !s.rules.city || !id) return 0;
    if (!['fort', 'fortress', 'transport'].includes(type)) return 0;
    const i = effI(s, id);
    return i >= 5 ? 2 : i >= 3 ? 1 : 0;
  }
  /**
   * V2.6：从目标站点沿己方、补给正常且未中断的铁路，寻找同一网络中的己方工业中心。
   * 工业中心 = 有铁路站点且有效工业 I ≥ 3。目标自身必须有站点。
   */
  function railNetworkCenter(s, id) {
    if (!s.rules.railNetwork || !s.rules.rail || !s.rules.city) return null;
    const p = s.owner[id];
    if (!p || !s.supplied[id] || !isRailStation(s, id)) return null;
    const q = [id], seen = { [id]: true };
    while (q.length) {
      const cur = q.shift();
      if (isRailStation(s, cur) && effI(s, cur) >= 3) return cur;
      for (const n of railNeighbors(s, cur)) {
        if (seen[n]) continue;
        if (s.owner[n] !== p || !s.supplied[n]) continue;
        if (railDamaged(s, cur, n)) continue;
        seen[n] = true; q.push(n);
      }
    }
    return null;
  }
  function railIndustryBonus(s, id, type) {
    if (!['fort', 'fortress', 'transport'].includes(type)) return 0;
    return railNetworkCenter(s, id) ? 1 : 0;
  }
  /** V2.7：商业市场节点 = 天然商业中心或已建商业设施，且己方补给正常。 */
  function isMarketNode(s, id) {
    if (!s.rules.marketNetwork || !s.rules.city) return false;
    if (!s.owner[id] || !s.supplied[id]) return false;
    return hasTrait(s, id, 'commercial') || (s.fac[id].com || 0) >= 1;
  }
  /** V2.7：只读状态；工业中心沿连续己方铁路是否能到达市场节点。 */
  function marketAccess(s, id) {
    if (!s.rules.marketNetwork || !s.rules.city) return null;
    const p = s.owner[id];
    if (!p || !s.supplied[id] || !isRailStation(s, id) || effI(s, id) < 3) return null;
    if (isMarketNode(s, id)) return 'market';
    const q = [id], seen = { [id]: true };
    while (q.length) {
      const cur = q.shift();
      for (const n of railNeighbors(s, cur)) {
        if (seen[n]) continue;
        if (s.owner[n] !== p || !s.supplied[n]) continue;
        if (railDamaged(s, cur, n)) continue;
        seen[n] = true;
        if (isMarketNode(s, n) && isRailStation(s, n)) return 'market';
        q.push(n);
      }
    }
    return 'isolated';
  }
  /** V3.0：战略资源铁水通道计算（能源/钢铁/粮仓/稀土，产地或其相邻己方城通过完好铁路/海运连通首都才点亮） */
  function resourceInfo(s, p) {
    const empty = { energy: 0, steel: 0, grain: 0, rare: 0, active: { energy: [], steel: [], grain: [], rare: [] }, offline: { energy: [], steel: [], grain: [], rare: [] }, connected: new Set() };
    if (!s.rules.resources || !s.rules.city || !p || !s.players[p]) return empty;
    const ck = 'res:' + p + ':' + s.round + ':' + Object.keys(s.railDown || {}).length + ':' + Object.keys(s.customRails || {}).length;
    if (s._cache && s._cache[ck]) return s._cache[ck];
    const cap = s.players[p].capital;
    if (!cap || s.owner[cap] !== p) return empty;
    const hubPorts = [];
    if (s.rules.ports) {
      for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id] && info(s, id).port === 1) hubPorts.push(id);
    }
    const trunkReached = new Set();
    const q = [];
    const capHasEdge = railNeighbors(s, cap).length > 0 || (s.g.sea[cap] || []).length > 0 || (s.rules.ports && info(s, cap).port === 1 && hubPorts.length >= 2);
    const seedList = capHasEdge ? [cap] : [cap, ...(s.g.land[cap] || []).filter((n) => s.owner[n] === p && s.supplied[n])];
    for (const cid of seedList) {
      const hasEdge = railNeighbors(s, cid).length > 0 || (s.g.sea[cid] || []).length > 0 || (s.rules.ports && info(s, cid).port === 1 && hubPorts.length >= 2);
      if (hasEdge && !trunkReached.has(cid)) { trunkReached.add(cid); q.push(cid); }
    }
    const capAdj = new Set([cap, ...(s.g.land[cap] || []).filter((n) => s.owner[n] === p && s.supplied[n])]);
    while (q.length) {
      const cur = q.shift();
      for (const n of railNeighbors(s, cur)) {
        if (trunkReached.has(n) || s.owner[n] !== p || !s.supplied[n] || railDamaged(s, cur, n)) continue;
        trunkReached.add(n); q.push(n);
      }
      for (const n of (s.g.sea[cur] || [])) {
        if (trunkReached.has(n) || s.owner[n] !== p || !s.supplied[n]) continue;
        trunkReached.add(n); q.push(n);
      }
      if (s.rules.ports && info(s, cur).port === 1 && hubPorts.length >= 2) {
        for (const hp of hubPorts) {
          if (trunkReached.has(hp)) continue;
          trunkReached.add(hp); q.push(hp);
        }
      }
    }
    for (const id of s.g.ids) {
      const res = info(s, id).res;
      if (!res || s.owner[id] !== p) continue;
      const ok = s.supplied[id] && (
        capAdj.has(id) ||
        trunkReached.has(id) ||
        (s.g.land[id] || []).some((n) => s.owner[n] === p && s.supplied[n] && trunkReached.has(n))
      );
      if (ok) { empty[res]++; empty.active[res].push(id); empty.connected.add(id); }
      else empty.offline[res].push(id);
    }
    if (s._cache) s._cache[ck] = empty;
    return empty;
  }
  function marriageResourceBonus(s, p) {
    if (!s.rules.marriageResourceShare || !s.rules.resources || !s.rules.city || !p) return null;
    const pact = activeMarriageOf(s, p);
    if (!pact || !pact.res) return null;
    const other = pact.a === p ? pact.b : pact.a;
    if (!other || !s.players[other]) return null;
    const ri = resourceInfo(s, other);
    return ri[pact.res] > 0 ? { type: pact.res, other, amount: 1 } : null;
  }
  /** V3.0：按有效资源城市数量计算分级效果；4+ 维持最高档。 */
  function resourceEffects(s, p) {
    const ri = resourceInfo(s, p);
    let e = ri.energy, st = ri.steel, gr = ri.grain, ra = ri.rare;
    const marriageBonus = marriageResourceBonus(s, p);
    if (marriageBonus) {
      if (marriageBonus.type === 'energy') e += marriageBonus.amount;
      else if (marriageBonus.type === 'steel') st += marriageBonus.amount;
      else if (marriageBonus.type === 'grain') gr += marriageBonus.amount;
      else if (marriageBonus.type === 'rare') ra += marriageBonus.amount;
    }
    return {
      energy: e, steel: st, grain: gr, rare: ra,
      energyPairBonus: e >= 2 ? 2 : e >= 1 ? 1 : 0,
      energyIndustryDiscount: e >= 3 ? 3 : e >= 1 ? 2 : 0,
      steelDefense: st >= 1 ? 1 : 0,
      steelBuildDiscount: st >= 3 ? 2 : st >= 2 ? 1 : 0,
      grainExpandScale: gr >= 3 ? 16 : gr === 2 ? 15 : gr === 1 ? 14 : 12,
      grainShield: gr >= 1,
      rareReveal: ra >= 1,
      rareRevealRange: ra >= 3 ? 2 : ra >= 1 ? 1 : 0,
      rarePiercePower: ra >= 2 ? 2 : ra >= 1 ? 1 : 0,
      rareScoreBonus: ra >= 3 ? 1 : 0,
      rarePierceReady: ra >= 1 && (s.players[p].rarePierceRound || 0) !== s.round,
      active: ri.active,
      offline: ri.offline,
      connected: ri.connected,
      marriageBonus,
    };
  }
  function rarePierceFor(s, p, id, def) {
    const empty = { amt: 0, from: null, parts: [] };
    if (!s.rules.resources || !s.rules.city || !p || !s.players[p]) return empty;
    const re = resourceEffects(s, p);
    if (!re.rarePierceReady || !re.rarePiercePower) return empty;
    let rem = re.rarePiercePower;
    const parts = [];
    const allowFort = re.rarePiercePower >= 2;
    const steel = Math.min(rem, def.steelDef || 0);
    if (steel > 0) { rem -= steel; parts.push(`钢铁${steel}`); }
    const terr = Math.min(rem, def.terrain || 0);
    if (terr > 0) { rem -= terr; parts.push(`地形${terr}`); }
    if (allowFort && rem > 0) {
      const bar = Math.min(rem, def.barrier || 0);
      if (bar > 0) { rem -= bar; parts.push(`屏障${bar}`); }
    }
    if (allowFort && rem > 0) {
      const lvl = Math.min(rem, def.level || 0);
      if (lvl > 0) { rem -= lvl; parts.push(`工事${lvl}`); }
    }
    const amt = re.rarePiercePower - rem;
    if (!amt) return empty;
    const from = steel > 0 ? 'steel' : terr > 0 ? 'terrain' : parts[0].startsWith('屏障') ? 'barrier' : 'level';
    return { amt, from, parts };
  }
  /** V2.9：工业中心战时缴获冷却状态 */
  function industryLootReady(s, id) {
    if (!s.rules.industryLoot || !s.rules.city || !id || effI(s, id) < 3) return null;
    const cd = s.rules.industryLootCooldown || 5;
    const last = (s.lootedRound && s.lootedRound[id]) || 0;
    const left = last ? Math.max(0, cd - (s.round - last)) : 0;
    return { ready: left === 0, cooldownLeft: left };
  }
  /** V2.9：同一连续己方铁水联运网（完好铁路 + 海运渡口 + 枢纽港互通）内的“工业中心 × 商业市场”自动产销配对。 */
  function isMarketPort(s, id) { return !!(s.rules.ports && (info(s, id).port || 0) >= 1); }
  function isMarketHubNode(s, id) { return isRailStation(s, id) || isMarketPort(s, id); }
  function marketLinkInfo(s, p) {
    const empty = { pairs: 0, pairCap: s.rules.marketPairCap || 3, rawPairs: 0, gold: 0, score: 0, mobilizedReady: false, indTotal: 0, mktTotal: 0, seaUsed: false, linkedIds: new Set() };
    if (!s.rules.marketLink || !s.rules.city || !p || !s.players[p]) return empty;
    const ck = 'ml:' + p + ':' + s.round + ':' + (s.players[p].marketMobRound || 0) + ':' + Object.keys(s.railDown || {}).length;
    if (s._cache && s._cache[ck]) return s._cache[ck];
    const hubPorts = [];
    if (s.rules.ports) {
      for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id] && info(s, id).port === 1) hubPorts.push(id);
    }
    const seen = {};
    let rawPairs = 0, indTotal = 0, mktTotal = 0, seaUsed = false;
    const linkedIds = new Set();
    for (const id of s.g.ids) {
      if (seen[id] || s.owner[id] !== p || !s.supplied[id]) continue;
      const hasEdge = railNeighbors(s, id).length > 0 || (s.g.sea[id] || []).length > 0 || (s.rules.ports && info(s, id).port === 1 && hubPorts.length >= 2);
      if (!hasEdge) continue;
      const comp = [];
      let compSea = false;
      const q = [id]; seen[id] = true;
      while (q.length) {
        const cur = q.shift();
        comp.push(cur);
        for (const n of railNeighbors(s, cur)) {
          if (seen[n] || s.owner[n] !== p || !s.supplied[n] || railDamaged(s, cur, n)) continue;
          seen[n] = true; q.push(n);
        }
        for (const n of (s.g.sea[cur] || [])) {
          if (seen[n] || s.owner[n] !== p || !s.supplied[n]) continue;
          compSea = true;
          seen[n] = true; q.push(n);
        }
        if (s.rules.ports && info(s, cur).port === 1 && hubPorts.length >= 2) {
          for (const hp of hubPorts) {
            if (seen[hp]) continue;
            compSea = true;
            seen[hp] = true; q.push(hp);
          }
        }
      }
      if (comp.length < 2) continue;
      let ind = 0, mkt = 0, active = 0;
      for (const cid of comp) {
        if (!isMarketHubNode(s, cid)) continue;
        const isI = effI(s, cid) >= 3;
        const isM = isMarketNode(s, cid);
        if (isI) ind++;
        if (isM) mkt++;
        if (isI || isM) active++;
      }
      indTotal += ind; mktTotal += mkt;
      const pComp = Math.min(ind, mkt, Math.floor(active / 2));
      if (pComp > 0) {
        rawPairs += pComp;
        if (compSea) seaUsed = true;
        for (const cid of comp) linkedIds.add(cid);
      }
    }
    const pairCap = (s.rules.marketPairCap || 3) + (s.rules.resources ? resourceEffects(s, p).energyPairBonus : 0);
    const pairs = Math.min(pairCap, rawPairs);
    const gold = pairs * (s.rules.marketPairGold || 2) - (s.rules.marketPairSoftFrom && pairs > s.rules.marketPairSoftFrom ? (pairs - s.rules.marketPairSoftFrom) * ((s.rules.marketPairGold || 2) - (s.rules.marketPairSoftGold || 1)) : 0);
    const score = pairs >= (s.rules.marketPairScoreMin || 1) ? (s.rules.marketPairScore || 1) : 0;
    const mobilizedReady = pairs >= (s.rules.marketMobilizePairs || 2) && (s.players[p].marketMobRound || 0) !== s.round;
    const resObj = { pairs, pairCap, rawPairs, gold, score, mobilizedReady, indTotal, mktTotal, seaUsed, linkedIds };
    if (s._cache) s._cache[ck] = resObj;
    return resObj;
  }
  /** 目标通过海上渡口连接到的己方补给港口；best 为最高港口等级 */
  function portAssist(s, target, player) {
    if (!s.rules.ports || !s.rules.city) return { best: 0, sea: false };
    let best = 0, sea = false;
    for (const nb of s.g.sea[target]) {
      if (s.owner[nb] === player && s.supplied[nb]) { sea = true; best = Math.max(best, info(s, nb).port || 0); }
    }
    return { best, sea };
  }
  /** V2.3：连续己方铁路，把后方站点与目标前线的己方邻接城市连接起来，最多 +1 */
  // V2.4：铁路区段战损。区段以两端城市排序后的字符串为键，状态随对局保存。
  function railKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function railNeighbors(s, id) {
    const base = (s.g && s.g.rail && s.g.rail[id]) || [];
    const cr = s.customRails;
    if (!cr) return base;
    let extra = null;
    for (const k in cr) {
      const seg = cr[k];
      if (seg.from === id) (extra ||= []).push(seg.to);
      else if (seg.to === id) (extra ||= []).push(seg.from);
    }
    return extra ? base.concat(extra) : base;
  }
  function allRailSegments(s) {
    const base = (s.g && s.g.railSegments) || [];
    const cr = s.customRails;
    if (!cr) return base;
    const extra = Object.values(cr);
    return extra.length ? base.concat(extra) : base;
  }
  function hasRailEdge(s, a, b) {
    return ((s.g && s.g.rail && s.g.rail[a]) || []).includes(b) || !!(s.customRails && s.customRails[railKey(a, b)]);
  }
  function customRailCount(s, p) {
    if (!s.customRails) return 0;
    let n = 0;
    for (const k in s.customRails) if (s.customRails[k].by === p) n++;
    return n;
  }
  function buildRailTargets(s, p, id) {
    if (!s.rules.rail || !s.rules.city || !id || s.owner[id] !== p || !s.supplied[id]) return [];
    const cap = s.players[p] && s.players[p].capital;
    const srcHasNet = railNeighbors(s, id).length > 0 || cap === id;
    const out = [];
    for (const nb of (s.g.land[id] || [])) {
      if (s.owner[nb] !== p || !s.supplied[nb]) continue;
      if (hasRailEdge(s, id, nb)) continue;
      if (!srcHasNet && railNeighbors(s, nb).length === 0 && cap !== nb) continue;
      out.push(nb);
    }
    return out;
  }
  function railDamaged(s, a, b) { return !!(s.railDown && s.railDown[railKey(a, b)]); }
  /** 天然枢纽必须实际位于既有或自建铁路线上，才视为 1 级站点；避免无铁路城市白拿资格。 */
  function isRailStation(s, id) {
    return ((s.fac[id] && s.fac[id].tr) || 0) >= 1 || (hasTrait(s, id, 'hub') && railNeighbors(s, id).length > 0);
  }
  function railDownAt(s, id) {
    return allRailSegments(s).filter((seg) => (seg.from === id || seg.to === id) && railDamaged(s, seg.from, seg.to));
  }
  /** 只有两端都由己方控制且补给正常的区段才允许抢修，避免修好铁路帮敌人。 */
  function railRepairableAt(s, id, player) {
    return railDownAt(s, id).filter((seg) => s.owner[seg.from] === player && s.owner[seg.to] === player && s.supplied[seg.from] && s.supplied[seg.to]);
  }
  function damageRailAt(s, id) {
    if (!s.rules.railDamage) return [];
    const broken = [];
    for (const seg of allRailSegments(s)) {
      if (seg.from !== id && seg.to !== id) continue;
      const key = railKey(seg.from, seg.to);
      if (!s.railDown[key]) s.railDown[key] = { from: seg.from, to: seg.to, railwayId: seg.railwayId, round: s.round };
      broken.push(seg);
    }
    return broken;
  }
  function repairRailAt(s, id, player) {
    const fixed = railRepairableAt(s, id, player);
    for (const seg of fixed) delete s.railDown[railKey(seg.from, seg.to)];
    return fixed;
  }
  function railTraverseFor(s, target, player) {
    const empty = { hasStation: false, hasCapital: false, hasIndustry: false, edges: 0 };
    if (!s.rules.rail || !s.rules.city || !s.g.rail || !target) return empty;
    const cap = s.players[player] && s.players[player].capital;
    const q = [];
    const seen = new Set();
    const edges = new Set();
    let hasStation = false, hasCapital = false, hasIndustry = false;
    for (const n of s.g.land[target]) {
      if (s.owner[n] !== player || !s.supplied[n]) continue;
      if (!railNeighbors(s, n).some((x) => s.owner[x] === player && s.supplied[x] && !railDamaged(s, n, x))) continue;
      if (!seen.has(n)) {
        seen.add(n); q.push({ id: n, d: 0 });
        if (isRailStation(s, n)) hasStation = true;
      }
    }
    if (!q.length) return empty;
    while (q.length) {
      const cur = q.shift();
      if (cur.d > 0 && isRailStation(s, cur.id)) hasStation = true;
      if (cap && cur.id === cap) hasCapital = true;
      if (s.rules.industry && effI(s, cur.id) >= 3) hasIndustry = true;
      for (const n of railNeighbors(s, cur.id)) {
        if (s.owner[n] !== player || !s.supplied[n] || railDamaged(s, cur.id, n)) continue;
        edges.add(railKey(cur.id, n));
        if (!seen.has(n)) { seen.add(n); q.push({ id: n, d: cur.d + 1 }); }
      }
    }
    return { hasStation, hasCapital, hasIndustry, edges: edges.size };
  }
  function railSupport(s, target, player, forAttack) {
    const infoR = railTraverseFor(s, target, player);
    if (!infoR.hasStation) return 0;
    if (forAttack && infoR.hasCapital && infoR.hasIndustry) return 2;
    return 1;
  }
  function railAttackSave(s, target, player) {
    const infoR = railTraverseFor(s, target, player);
    const need = s.rules.railLogisticsEdges ?? 8;
    return infoR.hasStation && infoR.edges >= need ? 1 : 0;
  }
  /** port 值：1=枢纽港(+2)，2=区域港口(+1)；数值越大不代表等级越高 */
  function navalSupport(pa) { return pa.sea ? (pa.best === 1 ? 2 : pa.best === 2 ? 1 : 0) : 0; }
  /** 目标没有陆路己方补给邻接、只能跨海抵达 */
  function seaOnly(s, target, player) {
    const sea = s.g.sea[target].some((n) => s.owner[n] === player && s.supplied[n]);
    if (!sea) return false;
    return !s.g.land[target].some((n) => s.owner[n] === player && s.supplied[n]);
  }
  function capacityUsed(s, id) { const f = s.fac[id]; return f.com + f.tr + s.level[id]; }
  function logisticsOf(s, id, p) {
    let l = info(s, id).attr.L;
    for (const n of s.g.nb[id]) if (s.owner[n] === p && s.supplied[n] && (info(s, n).attr.T >= 4 || hasTrait(s, n, 'hub'))) { l += 1; break; }
    return Math.min(5, l);
  }
  /** V2.9：目标中立且与己方补给铁路站点之间有未损坏铁路区段，视为沿铁路扩张。 */
  function railExpandSource(s, p, id) {
    if (!s.rules.railExpand || !s.rules.rail || !s.rules.city || !id || s.owner[id]) return null;
    if (!railNeighbors(s, id).length) return null;
    for (const n of s.g.land[id]) {
      if (s.owner[n] !== p || !s.supplied[n] || !isRailStation(s, n)) continue;
      if (!railNeighbors(s, n).includes(id)) continue;
      if (railDamaged(s, n, id)) continue;
      return n;
    }
    return null;
  }
  function railComponentLength(s, source, p) {
    if (!s.g.rail || !source || !railNeighbors(s, source).length) return 0;
    const seen = new Set([source]);
    const edges = new Set();
    const q = [source];
    while (q.length) {
      const cur = q.shift();
      for (const n of railNeighbors(s, cur)) {
        if (s.owner[n] !== p || !s.supplied[n] || railDamaged(s, cur, n)) continue;
        edges.add(railKey(cur, n));
        if (!seen.has(n)) { seen.add(n); q.push(n); }
      }
    }
    return edges.size;
  }
  function railExpandSave(s, p, id) {
    const source = railExpandSource(s, p, id);
    if (!source) return 0;
    const len = railComponentLength(s, source, p);
    const base = Math.max(2, s.rules.railExpandDiscount || 2);
    const max = Math.max(base, s.rules.railExpandMax || 4);
    return Math.min(max, base + Math.floor(len / 6));
  }
  function costOf(s, p, a) {
    const t = a.type;
    if (t === 'envoy') return {ap:1,gold:4};
    if (t === 'aid') return {ap:1,gold: Math.max(0,Math.min(6,s.rules.goldCap - (s.players[a.to]?.gold || 0)))};
    if (t === 'alliance') {
      const info = allianceRequestInfo(s, p, a.to);
      if (info.error) return { ap: 0, gold: 0, alliance: true, error: info.error };
      return { ap: info.cost.ap, gold: info.cost.gold, alliance: true, role: info.role };
    }
    if (t === 'breakAlliance') {
      if (!findBloc(s, p)) return null;
      return { ap: 0, gold: betrayalCost(s), breakAlliance: true };
    }
    if (t === 'blocCall') {
      const c = blocCallCost(s);
      return { ap: c.ap, gold: c.gold, blocCall: true };
    }
    if (t === 'blocLeader') return { ap: 0, gold: 0, blocLeader: true };
    if (t === 'vassal' || t === 'peace') return { ap: 1, gold: 0, diplo: true };
    if (t === 'marriage') return { ap: 1, gold: s.rules.marriageCost ?? 10, diplo: true };
    if (t === 'breakVassal') return { ap: 0, gold: s.rules.vassalIndependenceCost ?? 10, breakVassal: true };
    if (t === 'breakMarriage') return { ap: 0, gold: s.rules.story ? 0 : (s.rules.marriageBreakGold ?? 10), breakMarriage: true };
    if (t === 'rally') {
      if (!s.rules.frenzyRally || !s.rules.city) return null;
      const used = s.players[p].rallyRound === s.round;
      return { ap: 0, gold: s.rules.frenzyRallyBase, rally: true, used };
    }
    if (t === 'prepare') {
      const pc = s.rules.prepareCost || { ap: 2, gold: 6 };
      const max = s.rules.prepareMax ?? 3;
      const stack = (s.players[p] && s.players[p].prep) || 0;
      return { ap: pc.ap ?? 2, gold: pc.gold ?? 6, prepare: true, stack, max };
    }
    if (t === 'buildTheater') {
      if (!s.rules.theaters || !a.id) return null;
      const hc = s.rules.theaterHqCost || { ap: 1, gold: 6 };
      return { ap: hc.ap, gold: hc.gold };
    }
    if (t === 'setTheaterPosture') {
      if (!s.rules.theaters || !a.id) return null;
      return { ap: 0, gold: s.rules.theaterPostureCost ?? 3 };
    }
    if (t === 'disbandTheater') {
      if (!s.rules.theaters || !a.id) return null;
      return { ap: 0, gold: 0 };
    }
    if (t === 'industry') {
      if (!s.rules.industry || !s.rules.city || !a.id || !s.fac[a.id]) return null;
      const energySave = s.rules.resources ? resourceEffects(s, p).energyIndustryDiscount : 0;
      const th = theaterOfCity(s, p, a.id);
      const theaterSave = th && th.posture === 'logistics' ? 1 : 0;
      const igold = Math.max(1, (s.rules.industryBaseCost || 5) + (s.fac[a.id].ind || 0) - energySave - theaterSave);
      return { ap: 2, gold: igold, industrySave: 0, energySave, theaterSave };
    }
    if (t === 'buildRail') {
      if (!s.rules.rail || !s.rules.city || !a.id) return null;
      const r1 = info(s, a.id), r2 = a.to ? info(s, a.to) : null;
      const rough = (r1 && (r1.terrain === 'mountain' || r1.terrain === 'plateau')) || (r2 && (r2.terrain === 'mountain' || r2.terrain === 'plateau'));
      const built = customRailCount(s, p);
      const cap = s.rules.customRailCap ?? 6;
      const th = theaterOfCity(s, p, a.id);
      const theaterSave = th && th.posture === 'logistics' ? 1 : 0;
      return { ap: 2, gold: Math.max(1, (rough ? 10 : 8) - theaterSave), rough, built, cap, theaterSave };
    }
    if (t === 'repair') {
      if (!s.rules.railRepair || !s.rules.city) return null;
      let rap = (s.rules.railRepairCost && s.rules.railRepairCost.ap) || 1;
      const steelSave = s.rules.resources ? resourceEffects(s, p).steelBuildDiscount : 0;
      const rgold = Math.max(1, ((s.rules.railRepairCost && s.rules.railRepairCost.gold) || 2) - steelSave);
      let marketMob = false;
      if (s.rules.marketLink && a.id) {
        const ml = marketLinkInfo(s, p);
        if (ml.mobilizedReady && ml.linkedIds.has(a.id)) { rap = Math.max(0, rap - 1); marketMob = true; }
      }
      const th = a.id ? theaterOfCity(s, p, a.id) : null;
      const theaterMobileRepair = !!(th && th.posture === 'mobile');
      if (theaterMobileRepair) rap = 0;
      return { ap: rap, gold: rgold, marketMob, steelSave, theaterMobileRepair };
    }
    if (t === 'mobilize') {
      if (!s.rules.mobilize || !s.rules.city || !a.id) return null;
      return { ap: 0, gold: s.rules.mobilizeCost || 4 };
    }
    const base = (s.rules.city && s.rules.cityCost[t]) || s.rules.cost[t];
    if (!base) return null;
    // 侦察价格独立于城市设施折扣，允许 0 金保底行动。
    if (t === 'scout') return { ap: base.ap, gold: base.gold };
    if (t === 'fortress' && s.rules.fortUpgrade && a.id && s.level[a.id] === 1) {
      let uap = 1, marketMob = false;
      const steelSave = s.rules.resources ? resourceEffects(s, p).steelBuildDiscount : 0;
      if (s.rules.marketLink) {
        const ml = marketLinkInfo(s, p);
        if (ml.mobilizedReady && ml.linkedIds.has(a.id)) { uap = 0; marketMob = true; }
      }
      return { ap: uap, gold: Math.max(1, 5 - steelSave), upgrade: true, marketMob, steelSave };
    }
    let gold = base.gold; let ap = base.ap;
    if (t === 'attack' && s.rules.attackFree) ap = 0;
    const expedition = t === 'attack' && march(s,p,a.id) > 2 && !victoryGroup(s,p) ? 4 : 0;
    const fleetReady = t === 'attack' && s.foreign?.events['navy|' + p] && s.g.idSet.has(a.id) && seaOnly(s,a.id,p);
    if (!s.rules.city) {
      const out = Object.assign({}, base);
      if (t === 'attack') {
        const callSave = blocCallGoldSave(s, p, a.id);
        out.gold = Math.max(0, out.gold - callSave);
        out.callSave = callSave;
        if (s.foreign) {
          out.expedition = expedition;
          out.fleet = fleetReady ? Math.min(out.gold,2) : 0;
          out.gold += expedition - out.fleet;
        }
      }
      return out;
    }
    const id = a.id; const dir = id && s.fac[id] ? s.fac[id].dir : null;
    if (t === 'expand' && id && logisticsOf(s, id, p) <= 1) gold += s.rules.expandLogisticsExtra;
    if (t === 'expand' && s.rules.expandScale) {
      const scale = s.rules.resources ? resourceEffects(s, p).grainExpandScale : s.rules.expandScale;
      gold += Math.floor(territory(s, p) / scale);
    }
    if (t === 'expand' && s.rules.expandEcon) gold += Math.floor(info(s, id).attr.E / s.rules.expandEcon);
    let expansionSave = 0;
    let railExpand = 0;
    if (t === 'expand' && id && s.rules.city && seaOnly(s, id, p) && portAssist(s, id, p).best >= 1) expansionSave = Math.max(expansionSave, 1);
    if (t === 'expand' && id && s.rules.railExpand) {
      railExpand = railExpandSave(s, p, id);
      expansionSave = Math.max(expansionSave, railExpand);
    }
    const theaterMobileExpand = t === 'expand' && id && theaterExpandMobile(s, p, id) ? 1 : 0;
    gold -= (expansionSave + theaterMobileExpand);
    let discount = 0;
    if (t === 'commerce' && (dir === 'econ' || dir === 'balanced')) discount = Math.max(discount, 1);
    if (t === 'transport' && (dir === 'transport' || dir === 'balanced')) discount = Math.max(discount, 1);
    if ((t === 'fort' || t === 'fortress') && dir === 'defense') discount = Math.max(discount, 1);
    const industrySave = industryBonus(s, id, t);
    const railSave = railIndustryBonus(s, id, t);
    discount = Math.max(discount, industrySave, railSave);
    const steelSave = s.rules.resources && (t === 'fort' || t === 'fortress') ? resourceEffects(s, p).steelBuildDiscount : 0;
    const thBuild = id && ['commerce', 'transport', 'fort', 'fortress'].includes(t) ? theaterOfCity(s, p, id) : null;
    const theaterSave = thBuild && thBuild.posture === 'logistics' ? 1 : 0;
    gold -= (discount + steelSave + theaterSave);
    gold = Math.max(1, gold);
    let callSave = 0;
    let railAtkSave = 0;
    let theaterAtkSave = 0;
    if (t === 'attack') {
      railAtkSave = id ? railAttackSave(s, id, p) : 0;
      theaterAtkSave = id && theaterAttackContext(s, p, id).offense ? 1 : 0;
      gold = Math.max(1, gold - railAtkSave - theaterAtkSave);
      callSave = blocCallGoldSave(s, p, id);
      gold = Math.max(0, gold - callSave);
    }
    let marketMob = false;
    if (s.rules.marketLink && id && ['fort', 'fortress', 'transport', 'repair'].includes(t)) {
      const ml = marketLinkInfo(s, p);
      if (ml.mobilizedReady && ml.linkedIds.has(id)) {
        ap = Math.max(0, ap - 1);
        marketMob = true;
      }
    }
    const fleet = fleetReady ? Math.min(gold,2) : 0;
    return { ap, gold: gold + expedition - fleet, expedition, fleet, industrySave, railSave, steelSave, theaterSave, theaterMobileExpand, theaterAtkSave, expansionSave, railExpand, marketMob, callSave, railAtkSave };
  }

  function defensePower(s, id, level) {
    const d = baseDefense(s,id,level);
    d.campaignDef = s.owner[id] && s.foreign?.forts[id] === s.owner[id] ? 1 : 0;
    d.total += d.campaignDef;
    return d;
  }
  function baseDefense(s, id, level) {
    if (s.rules.city) {
      const o = s.owner[id]; const land = o && s.supplied[id] ? Math.min(2, cityTSupport(s, id, o)) : 0;
      const pa = o && s.supplied[id] ? portAssist(s, id, o) : { best: 0, sea: false };
      const naval = pa.sea && o && seaOnly(s, id, o) ? navalSupport(pa) : 0;
      const rail = o && s.supplied[id] ? railSupport(s, id, o) : 0;
      const paralyzedDef = !!(s.rules.theaters && o && isCityParalyzed(s, o, id));
      const sup = Math.max(0, Math.min(2, land + naval + rail) - (paralyzedDef ? 1 : 0));
      const defTh = s.rules.theaters && o && s.supplied[id] ? theaterOfCity(s, o, id) : null;
      const theaterDef = defTh ? (defTh.posture === 'defense' ? 1 : (defTh.posture === 'offense' || defTh.posture === 'logistics') ? -1 : 0) : 0;
      const isolated = !!(o && !s.supplied[id]);
      const persistent = isolated && isPersistentIsolation(s, id);
      const grainShield = !!(isolated && !persistent && s.rules.resources && o && resourceEffects(s, o).grainShield);
      const isoPenalty = isolated && s.rules.isolatedDefensePenalty && !grainShield ? s.rules.isolatedDefensePenalty : 0;
      const persistPenalty = persistent && s.rules.isolatedPersistentPenalty ? s.rules.isolatedPersistentPenalty : 0;
      const isoRounds = isolationRounds(s, id);
      const latePenalty = isolated && s.rules.isolationLatePenalty && isoRounds >= (s.rules.isolationLateFrom || 5) ? s.rules.isolationLatePenalty : 0;
      const db = o && !s.supplied[id] && !s.rules.isolationKeepsFort ? Math.max(0, level - 1) : level;
      const dt = naturalDef(s, id);
      const barrier = o && s.supplied[id] && hasTrait(s, id, 'barrier') ? 1 : 0;
      const steelDef = s.rules.resources && o && s.supplied[id] && db > 0 ? resourceEffects(s, o).steelDefense : 0;
      const vassalDef = vassalDefenseBonus(s, id);
      if (s.rules.cityDefenseLayers) {
        const mob = o && s.mobilized[id] && s.mobilized[id].player === o && s.mobilized[id].round === s.round ? 1 : 0;
        const total = Math.max(0, s.rules.cityDefBase + dt + barrier + db + steelDef + sup + mob + vassalDef + theaterDef - isoPenalty - persistPenalty - latePenalty);
        return { total, level: db, terrain: dt, barrier, steelDef, vassalDef, theaterDef, paralyzedDef, support: sup, landSupport: land, naval, rail, sea: pa.sea, bestPort: pa.best, bonus: total - s.rules.cityDefBase, mobilized: mob, isolated, persistent, isolatedRounds: isoRounds, isolatedPenalty: isoPenalty, persistentPenalty: persistPenalty, latePenalty };
      }
      const bonus = Math.max(0, Math.min(s.rules.cityDefBonusCap, dt + barrier + db + steelDef + sup));
      const total = Math.max(0, s.rules.cityDefBase + bonus + vassalDef + theaterDef - isoPenalty - persistPenalty - latePenalty);
      return { total, level: db, terrain: dt, barrier, steelDef, vassalDef, theaterDef, paralyzedDef, support: sup, landSupport: land, naval, rail, sea: pa.sea, bestPort: pa.best, bonus, isolated, persistent, isolatedRounds: isoRounds, isolatedPenalty: isoPenalty, persistentPenalty: persistPenalty, latePenalty };
    }
    const o = s.owner[id];
    const sup = o && s.supplied[id] ? supportCount(s, id, o) : 0;
    const vassalDef = vassalDefenseBonus(s, id);
    return { total: s.rules.baseDef + level + terrainBonus(s, id) + sup + vassalDef, level, terrain: terrainBonus(s, id), support: sup, vassalDef };
  }
  function surroundCount(s, p, id) {
    let n = 0;
    const targetOwner = s.owner[id];
    const allowAlly = !targetOwner || !isAllied(s, p, targetOwner);
    for (const nb of s.g.nb[id]) {
      const no = s.owner[nb];
      if (!no || !s.supplied[nb]) continue;
      if (no === p || (allowAlly && joint(s, p, no) && (!s.foreign || (s.g.land[id].includes(nb) && staging(s,p)[nb] > 0)))) n++;
    }
    return n;
  }
  function attackPower(s, p, id) {
    const exhaustStart = s.rules.storyFinalDuelTwoStartRound || 50;
    const exhaustAtk = (s.rules.story && (s.storyLateExhaust || s.storyFinalDuel) && s.round >= exhaustStart)
      ? Math.min(3, 1 + Math.floor((s.round - exhaustStart) / 10))
      : 0;
    const campaignAtk = Number(s.round <= s.campaign?.offensive[p]) + Number(resistanceAt(s, id) === p) + exhaustAtk;
    const callAtk = blocCallAttackBonus(s, p, id);
    const protectAtk = vassalProtectBonus(s, p, id);
    const prepAtk = Math.min(s.rules.prepareMax ?? 3, (s.players[p] && s.players[p].prep) || 0);
    const thAtkCtx = s.rules.theaters ? theaterAttackContext(s, p, id) : { offense: false, mobile: false, paralyzed: false };
    const defender = s.owner[id];
    const theaterAtk = (thAtkCtx.offense ? 1 : 0) + (thAtkCtx.mobile && defender && !s.supplied[id] ? 1 : 0);
    if (s.rules.city) {
      const land = cityTSupport(s, id, p);
      const pa = portAssist(s, id, p);
      const naval = pa.sea && seaOnly(s, id, p) ? navalSupport(pa) : 0;
      const rail = railSupport(s, id, p, true);
      const t = Math.max(0, Math.min(3, land + naval + rail) - (thAtkCtx.paralyzed ? 1 : 0));
      let surround = 0;
      if (s.rules.citySurround) { const n = surroundCount(s, p, id); surround = n >= 5 ? 2 : n >= s.rules.citySurroundMin ? 1 : 0; surround *= s.rules.citySurroundBonus; }
      const sg = s.siege[id];
      const siegeStacks = s.rules.siege && sg && sameSiegeCamp(s, p, sg.by) && sg.round < s.round ? Math.max(1, sg.stacks || 1) : 0;
      const baseSiege = siegeStacks ? (s.rules.siegeBonus + Math.max(0, siegeStacks - 1)) : 0;
      const supplySiegeBonus = s.rules.supplySiege && defender && !s.supplied[id] ? 1 : 0;
      const rawSiege = Math.min(s.rules.siegeBonusCap || 4, baseSiege + supplySiegeBonus);
      const indResist = s.rules.industrySiege && defender && s.supplied[id] && s.level[id] > 0 && effI(s, id) >= 3 ? 1 : 0;
      const defTh = s.rules.theaters && defender && s.supplied[id] ? theaterOfCity(s, defender, id) : null;
      const theaterSiegeResist = defTh && defTh.posture === 'defense' ? 1 : 0;
      const siegeResisted = Math.min(rawSiege, indResist + theaterSiegeResist);
      const siege = rawSiege - siegeResisted;
      return { total: s.rules.cityAtkBase + t + surround + siege + callAtk + protectAtk + prepAtk + campaignAtk + theaterAtk, campaignAtk, exhaustAtk, theaterAtk, paralyzedAtk: thAtkCtx.paralyzed, support: t, landSupport: land, naval, rail, sea: pa.sea, bestPort: pa.best, surround, siege, siegeStacks, rawSiege, baseSiege, supplySiegeBonus, siegeResisted, callAtk, protectAtk, prepAtk };
    }
    const sup = Math.max(0, supportCount(s, id, p, s.rules.atkSupportCap) - (thAtkCtx.paralyzed ? 1 : 0));
    const sg = s.siege[id];
    const siegeStacks = s.rules.siege && sg && sameSiegeCamp(s, p, sg.by) && sg.round < s.round ? Math.max(1, sg.stacks || 1) : 0;
    const sb = siegeStacks ? Math.min(s.rules.siegeBonusCap || 4, s.rules.siegeBonus + Math.max(0, siegeStacks - 1)) : 0;
    return { total: s.rules.baseAtk + sup + sb + callAtk + protectAtk + prepAtk + campaignAtk + theaterAtk, campaignAtk, exhaustAtk, theaterAtk, paralyzedAtk: thAtkCtx.paralyzed, support: sup, siege: sb, siegeStacks, callAtk, protectAtk, prepAtk };
  }
  /** 对 viewer 可见的战斗预估 */
  function preview(s, p, id, useTrue) {
    const kn = useTrue ? { level: s.level[id], exact: true } : knownLevel(s, p, id);
    const a = attackPower(s, p, id);
    const d = defensePower(s, id, kn.level);
    const rp = rarePierceFor(s, p, id, d);
    const finalDef = Math.max(0, d.total - rp.amt);
    return { atk: a.total, campaignDef: d.campaignDef, campaignAtk: a.campaignAtk, theaterAtk: a.theaterAtk || 0, theaterDef: d.theaterDef || 0, paralyzedAtk: !!a.paralyzedAtk, paralyzedDef: !!d.paralyzedDef, def: finalDef, atkSupport: a.support, atkNaval: a.naval || 0, atkRail: a.rail || 0, atkSiege: a.siege || 0, atkSiegeStacks: a.siegeStacks || 0, atkSiegeResisted: a.siegeResisted || 0, atkSupplySiege: a.supplySiegeBonus || 0, atkCall: a.callAtk || 0, atkPrep: a.prepAtk || 0, steelDef: d.steelDef || 0, rarePierce: rp.amt, rarePierceFrom: rp.from, rarePierceParts: rp.parts || [], defSupport: d.support, defNaval: d.naval || 0, defRail: d.rail || 0, defIsolated: !!d.isolated, defPersistent: !!d.persistent, defIsolationRounds: d.isolatedRounds || 0, defIsolationPenalty: d.isolatedPenalty || 0, defPersistentPenalty: d.persistentPenalty || 0, defLatePenalty: d.latePenalty || 0, sea: !!a.sea, surround: a.surround || 0, siege: a.siege, terrain: d.terrain, barrier: d.barrier || 0, level: kn.level, exact: !!kn.exact, autoReveal: !!kn.autoReveal, win: a.total > finalDef };
  }

  // ------------------------------------------------------------------ 首都选择
  function capitalCheck(s, p, id) {
    if (s.phase !== 'pick') return '现在不是选择首都阶段';
    if (s.current !== p) return '还没轮到该玩家';
    if (!s.g.idSet.has(id)) return '该地区不参与本局（岛屿/未开放）';
    if (s.owner[id]) return '该地区已被占据';
    if (s.rules.capitalPool && s.g.data.capitalPool && !s.g.data.capitalPool.some((c) => c.id === id)) return '竞技首都池：只能从候选城市中选择';
    for (const o of s.order) {
      if (o === p) continue;
      const other = s.players[o].capital;
      if (other && distance(s.g, id, other, s.rules.capitalMinDistance - 1) < s.rules.capitalMinDistance) return `各首都之间至少相隔 ${s.rules.capitalMinDistance} 条邻接边`;
    }
    return null;
  }
  function pickCapital(s, p, id) {
    const err = capitalCheck(s, p, id);
    if (err) return { ok: false, msg: err };
    s.owner[id] = p; s.players[p].capital = id; s.level[id] = s.rules.capitalLevel; s.claimed[id] = true;
    addLog(s, `${PNAME[p]}选择 ${info(s, id).short} 为首都。`);
    s.pickIdx++;
    if (s.pickIdx < s.order.length) s.current = s.order[s.pickIdx];
    else startPlay(s);
    return { ok: true };
  }
  function startPlay(s) {
    s.phase = 'playing';
    for (const p of s.order) s.players[p].gold = s.rules.startGold;
    s.round = 1; s.current = s.first;
    recomputeSupply(s);
    beginPhase(s);
    addLog(s, `第 1 回合开始，${PNAME[s.current]}行动。`);
  }
  function storyApBonus(s, p) {
    if (!s.rules.story || !s.startOwned) return 0;
    const total = Object.keys(s.startOwned).length;
    if (!total) return 0;
    let supplied = 0;
    for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id]) supplied++;
    const share = supplied / total;
    if (share >= (s.rules.storyApShare2 ?? 0.4)) return 2;
    if (share >= (s.rules.storyApShare1 ?? 0.2)) return 1;
    return 0;
  }
  function beginPhase(s) {
    for (const id in s.mobilized) if (s.mobilized[id].round < s.round) delete s.mobilized[id];
    const pl = s.players[s.current];
    pl.ap = s.rules.ap;
    if (s.rules.story) pl.ap += storyApBonus(s, s.current);
    if (s.round === 1 && s.current === s.last) pl.ap += s.rules.secondMoverAp;
    if (s.rules.comebackDiff && !s.rules.story) {
      const best = Math.max(...s.order.filter((p) => p !== s.current).map((p) => total(s, p)));
      const gap = best - total(s, s.current);
      if (gap >= s.rules.comebackDiff) { pl.ap += s.rules.comebackAp; pl.bonusAp = s.rules.comebackAp; addLog(s, `${PNAME[s.current]}落后 ${gap} 分，本阶段获得追赶行动力 +${s.rules.comebackAp} AP。`); }
      else pl.bonusAp = 0;
    } else pl.bonusAp = 0;
    s.mustChoose = pl.pendingCapital ? s.current : null;
  }

  // ------------------------------------------------------------------ 行动
  function canRally(s, p) {
    if (!s.rules.frenzyRally || !s.rules.city || s.phase !== 'playing') return false;
    const c = costOf(s, p, { type: 'rally' });
    return !!c && !c.used && s.players[p].gold >= c.gold;
  }
  function canPrepare(s, p) {
    if (phaseErr(s, p)) return false;
    const c = costOf(s, p, { type: 'prepare' });
    return !!c && c.stack < c.max && s.players[p].ap >= c.ap && s.players[p].gold >= c.gold;
  }
  function phaseErr(s, p) {
    if (s.phase !== 'playing') return '对局未在进行';
    if (s.current !== p) return '现在不是你的行动阶段';
    if (s.surrender) return '投降表决进行中';
    if (s.allianceOffer) return '结盟请求等待回应';
    if (s.diploOffer) return '外交请求等待回应';
    if (s.mustChoose === p) return '请先选择首都';
    return null;
  }
  function hasSuppliedNeighbor(s, id, p) { return s.g.nb[id].some((n) => s.owner[n] === p && s.supplied[n]); }
  function hasAttackSource(s, id, p) {
    if (s.foreign) return march(s,p,id) !== null;
    const fresh = s.rules.story && s.storyFreshCapture;
    const targetOwner = s.owner[id];
    const allowAlly = !targetOwner || !isAllied(s, p, targetOwner);
    if (resistanceAt(s, id) === p) return true;
    return s.g.nb[id].some((n) => {
      const no = s.owner[n];
      if (!no || !s.supplied[n]) return false;
      if (fresh && fresh[n] === s.round) return false;
      return no === p || (allowAlly && isAllied(s, p, no));
    });
  }

  /** 返回 null 表示可执行，否则返回原因 */
  function check(s, p, a) {
    const e = phaseErr(s, p);
    if (e) return e;
    const pl = s.players[p];
    const id = a.id;
    const c = costOf(s, p, a);
    if (!c) return '未知行动';
    if (a.type === 'envoy' || a.type === 'aid') {
      return missionError(s,p,a) || (pl.ap < c.ap ? '行动力不足' : pl.gold < c.gold ? '金币不足' : null);
    }
    if (s.rules.city && a.type === 'build') return '未知行动';
    if (a.type === 'rally') {
      if (c.used) return '本回合已征调过（每回合限 1 次）';
      return pl.gold < c.gold ? `金币不足（需要 ${c.gold} 金币）` : null;
    }
    if (a.type === 'prepare') {
      if (c.stack >= c.max) return `战备攻势已达上限（+${c.max}）`;
      if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      return null;
    }
    if (a.type === 'alliance') {
      const info = allianceRequestInfo(s, p, a.to);
      if (info.error) return info.error;
      if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      return null;
    }
    if (a.type === 'blocCall') {
      if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      const b = commandGroup(s, p);
      if (!b) return '需要先加入联盟或拥有附庸';
      if (b.leader !== p) return '只有盟主或宗主可以发出召集令';
      const c0 = b.call;
      if (c0 && s.round <= c0.throughRound) return '联盟已有召集令';
      if (b.lastCallRound != null && s.round - b.lastCallRound < (s.rules.blocCallInterval ?? 5)) return '召集令冷却中';
      if (!['attack', 'gold'].includes(a.mode)) return '召集令方式无效';
      const id = a.id;
      if (!s.owner[id] || s.owner[id] === p || isAllied(s, p, s.owner[id])) return '只能指定非联盟成员的敌城';
      if (s.foreign && (vassalOf(s,s.owner[id]) === p || activePact(s,p,s.owner[id]) || isAllied(s,p,vassalOf(s,s.owner[id])))) return '不能征讨受保护的势力';
      const participants = s.foreign ? b.members.concat(vassalsOf(s,p)) : b.members;
      if (!participants.some((m) => s.g.nb[id].some((n) => s.owner[n] === m))) return '目标必须与参战方接壤';
      return null;
    }
    if (a.type === 'blocLeader') {
      const b = findBloc(s, p);
      if (!b) return '需要先加入一个联盟';
      if (b.leader !== p) return '只有盟主可以让位';
      if (!a.to || a.to === p || !b.members.includes(a.to)) return '只能让位给同一联盟成员';
      return null;
    }
    if (a.type === 'breakAlliance') {
      const b = findBloc(s, p);
      if (!b) return '当前没有盟友';
      if (b.members.some(o => sameGroup(s,p,o))) return '不能退出共同胜利集团';
      if (b.locked && hasBlocExternal(s, b) && !mayRealign(s,p,b)) return '盟外仍有敌对势力，联盟锁定暂不能退出';
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      return null;
    }
    if (a.type === 'vassal' || a.type === 'peace' || a.type === 'marriage') {
      const info = diploRequestInfo(s, p, a.type, a.to, a.id, a.res);
      if (info.error) return info.error;
      if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      return null;
    }
    if (a.type === 'breakVassal') {
      if (!vassalOf(s, p)) return '当前不是附庸';
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      if (!canSecede(s,p)) return independenceHint(s,p);
      return null;
    }
    if (a.type === 'breakMarriage') {
      if (!activeMarriageOf(s, p)) return '当前没有和亲';
      if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
      return null;
    }
    if (!s.g.idSet.has(id)) return '该地区不参与游戏';
    if (s.rules.story && isStoryScorched(s, id) && (a.type === 'expand' || a.type === 'attack')) return '焦土地区暂时不可用';
    if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
    if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
    switch (a.type) {
      case 'expand':
        if (s.owner[id]) return '只能扩张到中立地区';
        if (!hasSuppliedNeighbor(s, id, p)) return '需要与一个“补给正常”的己方地区接壤';
        return null;
      case 'attack':
        if (!s.owner[id] || s.owner[id] === p) return '只能进攻敌方地区';
        {
          const owner = s.owner[id];
          const mySuz = vassalOf(s, p), targetSuz = vassalOf(s, owner);
          if (sameGroup(s,p,owner)) return '共同胜利集团成员不能互攻';
          if (activePact(s, p, owner)) return '停战或和亲期间不能进攻';
          if (mySuz && owner === mySuz) return '附庸不能进攻宗主';
          if (s.foreign && mySuz && activePact(s,mySuz,owner)) return '附庸不能进攻与宗主有和约的势力';
          if (mySuz && isAllied(s, mySuz, owner)) return '附庸不能进攻宗主的盟友';
          if (targetSuz === p) return '不能进攻自己的附庸';
          if (mySuz && targetSuz === mySuz) return '不能进攻同一宗主下的其他附庸';
          if (targetSuz && (isAllied(s, p, targetSuz) || activePact(s, p, targetSuz))) return '需先解除与宗主的联盟/停战/和亲';
        }
        if (s.rules.attackOnce && s.players[p].attackedRound === s.round) return '本回合已经进攻过一次';
        if (s.rules.story && s.rules.storyFirstRoundAttackOnce !== false && s.round === 1 && s.players[p].attackedRound === s.round) return '第一回合每方只能进攻一次';
        if (s.attackedRound[id] === s.round) return '该地区本回合已受到过一次攻击';
        if (!hasAttackSource(s, id, p)) {
          if (s.rules.story && s.storyFreshCapture && s.g.nb[id].some((n) => s.owner[n] === p && s.supplied[n] && s.storyFreshCapture[n] === s.round)) return '新占领的城市本回合不能作为进攻跳板';
          return s.foreign ? '需己方补给邻城、游击队或连续不超过5城的联合陆路' : '需要相邻的己方或盟军补给据点';
        }
        if (s.rules.theaters && theaterAttackContext(s, p, id).blockedByDefense) {
          return '固守态势战区禁止发动主动进攻，请先切换该战区态势';
        }
        if (isAllied(s, p, s.owner[id])) {
          const b = findBloc(s, p);
          if (b && b.locked && hasBlocExternal(s, b)) return '盟外仍有敌对势力，不能进攻锁定联盟的盟友';
          if (pl.gold < c.gold + betrayalCost(s)) return `背盟并进攻需要 ${betrayalCost(s)} 金币`;
        }
        return null;
      case 'build':
        if (s.owner[id] !== p) return '只能建设己方地区';
        if (!s.supplied[id]) return '孤立地区不能建设';
        if (s.level[id] >= s.rules.maxLevel) return '防御等级已达上限';
        if (s.builtRound[id] === s.round) return '该地区本回合已建设过';
        return null;
      case 'scout':
        if (!s.owner[id] || s.owner[id] === p) return '只能侦察敌方地区';
        return null;
      case 'repair': {
        if (!s.rules.railRepair) return '该版本未启用铁路抢修';
        if (s.owner[id] !== p) return '只能抢修己方地区的铁路';
        if (!s.supplied[id]) return '孤立地区不能抢修铁路';
        if (s.builtRound[id] === s.round) return '该地区本回合已行动过';
        if (!railRepairableAt(s, id, p).length) return '该地区周边没有可抢修的己方铁路（需两端均由己方控制且补给正常）';
        return null;
      }
      case 'buildTheater':
        return theaterCanBuildAt(s, p, id);
      case 'setTheaterPosture': {
        if (!s.rules.theaters) return '当前规则版本未启用战区系统';
        const th = theaterByHq(s, p, id);
        if (!th) return '该城不是己方战区司令部';
        if (!THEATER_POSTURE[a.posture]) return '无效的战区态势';
        if (th.posture === a.posture) return `该战区已处于「${THEATER_POSTURE[a.posture].name}」态势`;
        const cd = s.rules.theaterPostureCooldown ?? 2;
        if (th.postureRound != null && s.round - th.postureRound < cd) return `战区态势切换冷却中（还剩 ${cd - (s.round - th.postureRound)} 回合）`;
        return null;
      }
      case 'disbandTheater': {
        if (!s.rules.theaters) return '当前规则版本未启用战区系统';
        if (!theaterByHq(s, p, id)) return '该城不是己方战区司令部';
        return null;
      }
      case 'buildRail': {
        if (!s.rules.rail || !s.rules.city) return '该版本未启用铁路';
        if (s.owner[id] !== p) return '只能在己方地区修建铁路';
        if (!s.supplied[id]) return '孤立地区不能修建铁路';
        if (s.builtRound[id] === s.round) return '该地区本回合已行动过';
        const cap = s.rules.customRailCap ?? 6;
        if (customRailCount(s, p) >= cap) return `已达自建铁路上限（${cap} 段）`;
        const to = a.to;
        if (!to || !s.g.land[id].includes(to)) return '只能连接到陆路相邻城市';
        if (s.owner[to] !== p || !s.supplied[to]) return '目标相邻城市也须归己方控制且补给正常';
        if (hasRailEdge(s, id, to)) return '两城之间已有铁路相连';
        const myCap = s.players[p] && s.players[p].capital;
        if (railNeighbors(s, id).length === 0 && railNeighbors(s, to).length === 0 && myCap !== id && myCap !== to) {
          return '至少一端需已接入铁路网或为首都（支线延伸）';
        }
        return null;
      }
      case 'mobilize': {
        if (!s.rules.mobilize) return '该版本未启用战备动员';
        if (s.owner[id] !== p) return '只能动员己方地区';
        if (!s.supplied[id]) return '孤立地区不能动员';
        if (s.players[p].mobilizedRound === s.round) return '本回合已经动员过一次';
        if (!s.g.land[id].some((n) => s.owner[n] && s.owner[n] !== p)) return '只能动员与敌方陆路相邻的前线城市';
        return null;
      }
      case 'industry': {
        if (!s.rules.industry) return '该版本未启用工业';
        if (s.owner[id] !== p) return '只能建设己方地区';
        if (!s.supplied[id]) return '孤立地区不能工业化';
        const f = s.fac[id];
        if ((f.ind || 0) >= industryCap(s, id)) return `工业化已达本城上限（${industryCap(s, id)} 级）`;
        if (s.builtRound[id] === s.round) return '该地区本回合已建设过';
        return null;
      }
      case 'commerce': case 'transport': case 'fort': case 'fortress': case 'develop': {
        if (s.owner[id] !== p) return '只能建设己方地区';
        if (!s.supplied[id]) return '孤立地区不能建设';
        const f = s.fac[id]; const cap = info(s, id).capacity; const t = a.type;
        if (t === 'develop') { if (f.dir) return '该地区已选择过发展方向（每地区仅一次）'; return null; }
        if (s.builtRound[id] === s.round) return '该地区本回合已建设过';
        if (t === 'commerce' && f.com) return '商业设施每地区最多 1 个';
        if (t === 'transport' && f.tr >= 2) return '交通设施已达上限（2 级）';
        if (t === 'fort' && s.level[id] > 0) return '已有防御设施，不能重复建设工事';
        if (t === 'fortress' && s.level[id] >= 2) return '要塞已达上限';
        if (t === 'fortress' && s.level[id] === 1 && !s.rules.fortUpgrade) return '防御工事与要塞互斥，已有防御设施';
        const need = t === 'fortress' ? (s.level[id] === 1 ? 1 : 2) : 1;
        if (capacityUsed(s, id) + need > cap) return `建设容量不足（该地区 ${cap}，已用 ${capacityUsed(s, id)}，需要 ${need}）`;
        return null;
      }
    }
    return '未知行动';
  }

  function spend(s, p, a) {
    const c = costOf(s, p, a); const pl = s.players[p];
    const st = s.stats[p];
    if (a.type === 'industry') st.industryCost += c.gold;
    if (c.industrySave && ['fort', 'fortress', 'transport'].includes(a.type)) st.industryDiscountSaved += c.industrySave;
    if (c.railSave && c.railSave > (c.industrySave || 0)) st.railDiscount++;
    if (c.marketMob) { pl.marketMobRound = s.round; st.marketMobUsed++; }
    pl.ap -= c.ap; pl.gold -= c.gold;
  }
  function award(s, p, id) {
    if (s.rules.story) return 0;
    const r = info(s, id);
    if (s.claimed[id]) return 0;
    let pts = 0; let tags = [];
    if (s.rules.pointsByS) { pts = Math.max(0, r.attr.S - s.rules.pointsBySBase); if (!pts) return 0; tags = ['战略']; }
    else {
      if (r.provCap) { pts += s.rules.pointsProvCap; tags.push('省会'); }
      if (r.coast) { pts += s.rules.pointsCoast; tags.push('沿海'); }
      if (r.hub) { pts += s.rules.pointsHub; tags.push('枢纽'); }
    }
    if (!tags.length) return 0;
    if (s.rules.strategicCap) {
      s.stratPending[p] += pts; s.claimed[id] = true;
      addLog(s, `${PNAME[p]}首次占领${r.short}（${tags.join('·')}）战略 +${pts} 分，本回合结算。`);
      return pts;
    }
    s.claimed[id] = true; s.players[p].s3 += pts;
    addLog(s, `${PNAME[p]}首次占领${r.short}（${tags.join('·')}）+${pts} 分。`);
    return pts;
  }

  function perform(s, p, a) {
    const err = check(s, p, a);
    if (err) return { ok: false, msg: err };
    if (a.type === 'rally') {
      const pl = s.players[p]; const c = costOf(s, p, a);
      pl.gold -= c.gold; pl.ap += 1; pl.rallyRound = s.round; pl.rallyCount = 1;
      s.stats[p].rally = (s.stats[p].rally || 0) + 1;
      bumpVer(s);
      addLog(s, `${PNAME[p]}花 ${c.gold} 金币征调：本阶段 +1 AP（每回合限 1 次）。`, p);
      return { ok: true, type: 'rally', id: null, gold: c.gold };
    }
    if (a.type === 'prepare') {
      const pl = s.players[p]; const c = costOf(s, p, a);
      pl.ap -= c.ap; pl.gold -= c.gold; pl.prep = Math.min(c.max, (pl.prep || 0) + 1);
      s.stats[p].prepare = (s.stats[p].prepare || 0) + 1;
      bumpVer(s);
      addLog(s, `${PNAME[p]}整军备战：战备攻势 +1（当前 +${pl.prep}/${c.max}，攻城时生效、攻克后消耗）。`, p);
      const out = { ok: true, type: 'prepare', id: null, ap: c.ap, gold: c.gold, prep: pl.prep };
      if (s.phase === 'playing' && pl.ap <= 0 && !canRally(s, p)) out.autoEnd = true;
      return out;
    }
    if (a.type === 'envoy' || a.type === 'aid') return sendMission(s,p,a);
    if (a.type === 'alliance') return requestAlliance(s, p, a.to);
    if (a.type === 'breakAlliance') return breakAlliance(s, p);
    if (a.type === 'blocCall') return issueBlocCall(s, p, a);
    if (a.type === 'blocLeader') return transferBlocLeader(s, p, a.to);
    if (a.type === 'vassal') return requestDiplo(s, p, 'vassal', a.to, null);
    if (a.type === 'peace') return requestDiplo(s, p, 'peace', a.to, a.id);
    if (a.type === 'marriage') return requestDiplo(s, p, 'marriage', a.to, null, a.res);
    if (a.type === 'breakVassal') return breakVassal(s, p);
    if (a.type === 'breakMarriage') return breakMarriage(s, p);
    const id = a.id; const r = info(s, id); const st = s.stats[p];
    if (a.type === 'attack' && isAllied(s, p, s.owner[id])) {
      const br = breakAlliance(s, p, true);
      if (!br.ok) return br;
    }
    if (a.type === 'attack' && s.owner[id]) {
      const relief = s.campaign?.relief;
      if (relief && p === relief.ally && isAllied(s,p,relief.patron) && s.owner[id] === relief.enemy) s.foreign.events.assisted = s.round;
      shift(s,s.owner[id],p,-12,-4);
      const suz = vassalOf(s, s.owner[id]);
      if (suz && suz !== p) {
        const spec = vassalProtectSpec(s, s.owner[id]);
        s.protect = s.protect || {};
        const key = `${suz}|${p}`;
        const prev = s.protect[key];
        const nextUntil = s.round + spec.rounds;
        if (!prev || typeof prev === 'number' || spec.bonus > (prev.bonus || 0) || (spec.bonus === prev.bonus && nextUntil > prev.until)) {
          s.protect[key] = { until: nextUntil, bonus: spec.bonus };
        }
        addLog(s, `${PNAME[p]}进攻${PNAME[suz]}的${bond(s, s.owner[id])}附庸${PNAME[s.owner[id]]}，${PNAME[suz]}进入保护状态（${spec.rounds} 回合内对${PNAME[p]}进攻 +${spec.bonus}）。`);
      }
    }
    s.events = [];
    const cost = costOf(s, p, a);
    const paidGold = cost.gold;
    const usedMarketMob = !!cost.marketMob;
    spend(s, p, a);
    if (s.foreign && a.type === 'attack') {
      const call = activeBlocCall(s,p,id), leader = commandGroup(s,p)?.leader;
      if (call && leader !== p) {
        const key = 'answer|' + leader + '|' + call.fromRound + '|' + p;
        if (!s.foreign.events[key]) {
          shift(s,leader,p,10,5);
          s.foreign.events[key] = true;
          addLog(s, PNAME[p] + '响应' + PNAME[leader] + '的召集令，双方关系改善。');
        }
      }
    }
    bumpVer(s);
    if (s.rules.city && (a.type === 'expand' || a.type === 'attack')) {
      const pa = portAssist(s, id, p);
      const pl = s.players[p];
      if (paidGold > 0 && pa.sea && pa.best === 1 && seaOnly(s, id, p) && pl.seaRefundRound !== s.round) {
        pl.gold = Math.min(s.rules.goldCap, pl.gold + 1);
        pl.seaRefundRound = s.round;
        addLog(s, '枢纽港海运补贴：本次跨海行动返还 1 金币。', p);
      }
    }
    let res = { ok: true, type: a.type, id };
    if (a.type === 'expand') {
      s.owner[id] = p; s.level[id] = 0;
      st.expand++;
      award(s, p, id);
      recomputeSupply(s);
      addLog(s, `${PNAME[p]}扩张：占领 ${r.short}。`);
      s.events.push({ type: 'expand', id, p });
    } else if (a.type === 'commerce' || a.type === 'transport' || a.type === 'fort' || a.type === 'fortress') {
      const f = s.fac[id]; s.builtRound[id] = s.round; st.build++;
      if (a.type === 'commerce') { f.com = 1; st.commerceBuilt++; } else if (a.type === 'transport') f.tr++; else s.level[id] = a.type === 'fort' ? 1 : 2;
      const nm = { commerce: '商业设施', transport: '交通设施', fort: '防御工事', fortress: '要塞' }[a.type];
      addLog(s, `${PNAME[p]}在 ${r.short} 建成${nm}${usedMarketMob ? '（产销动员 −1 AP）' : ''}。`, p);
      s.events.push({ type: 'build', id, p });
    } else if (a.type === 'develop') {
      s.fac[id].dir = a.dir || 'balanced'; st.build++;
      addLog(s, `${PNAME[p]}确定 ${r.short} 的发展方向：${DIR_NAME[s.fac[id].dir]}。`);
    } else if (a.type === 'mobilize') {
      s.mobilized[id] = { player: p, round: s.round };
      s.players[p].mobilizedRound = s.round;
      st.mobilize++;
      addLog(s, `${PNAME[p]}在 ${r.short} 进行战备动员：本回合防御 +1。`, p);
      s.events.push({ type: 'mobilize', id, p });
    } else if (a.type === 'industry') {
      const oldEff = effI(s, id);
      s.fac[id].ind = (s.fac[id].ind || 0) + 1;
      const newEff = effI(s, id);
      s.builtRound[id] = s.round; st.build++; st.industry++;
      if (oldEff < 3 && newEff >= 3) st.industryThreshold3++;
      if (oldEff < 5 && newEff >= 5) st.industryThreshold5++;
      addLog(s, `${PNAME[p]}在 ${r.short} 推进工业化 → ${s.fac[id].ind} 级。`, p);
      s.events.push({ type: 'industry', id, p });
    } else if (a.type === 'repair') {
      const fixed = repairRailAt(s, id, p);
      s.builtRound[id] = s.round; st.build++; st.railRepair += fixed.length;
      res.count = fixed.length;
      addLog(s, `${PNAME[p]}在 ${r.short} 抢修 ${fixed.length} 段铁路${usedMarketMob ? '（产销动员 −1 AP）' : ''}。`, p);
      s.events.push({ type: 'repair', id, p, count: fixed.length });
    } else if (a.type === 'buildTheater') {
      s.theaters ||= {};
      s.theaters[p] ||= [];
      const tid = 't' + (++s.theaterSeq);
      const tname = `${r.short}战区`;
      const th = { id: tid, hq: id, name: tname, posture: a.posture && THEATER_POSTURE[a.posture] ? a.posture : 'logistics', foundedRound: s.round, postureRound: null, supplyCutRound: null };
      if (th.posture === 'offense') {
        for (const o of playerTheaters(s, p)) if (o.posture === 'offense') o.posture = 'logistics';
      }
      s.theaters[p].push(th);
      res.theater = th;
      recomputeSupply(s);
      addLog(s, `${PNAME[p]}在 ${r.short} 设立「${tname}」司令部（默认：${THEATER_POSTURE[th.posture].icon} ${THEATER_POSTURE[th.posture].name}态势，编制 ${playerTheaters(s, p).length}/${theaterCap(s, p)}）。`, p);
    } else if (a.type === 'setTheaterPosture') {
      const th = theaterByHq(s, p, id);
      if (a.posture === 'offense') {
        for (const o of playerTheaters(s, p)) if (o !== th && o.posture === 'offense') {
          o.posture = 'logistics';
          addLog(s, `${PNAME[p]}「${o.name}」自动由主攻转为🚆后勤（全军同时限 1 个主攻战区）。`, p);
        }
      }
      th.posture = a.posture;
      th.postureRound = s.round;
      res.theater = th;
      addLog(s, `${PNAME[p]}将「${th.name}」切换为 ${THEATER_POSTURE[th.posture].icon} ${THEATER_POSTURE[th.posture].name}态势。`);
    } else if (a.type === 'disbandTheater') {
      const arr = s.theaters && s.theaters[p];
      const idx = arr ? arr.findIndex((t) => t && t.hq === id) : -1;
      if (idx >= 0) {
        const [removed] = arr.splice(idx, 1);
        recomputeSupply(s);
        addLog(s, `${PNAME[p]}撤销了「${removed.name}」司令部（${r.short}）。`, p);
      }
    } else if (a.type === 'buildRail') {
      const to = a.to;
      s.customRails ||= {};
      s.customRails[railKey(id, to)] = { from: id, to, railwayId: 'custom', category: 'custom', by: p, round: s.round };
      s.builtRound[id] = s.round; st.build++; st.customRail = (st.customRail || 0) + 1;
      res.to = to;
      addLog(s, `${PNAME[p]}修建了 ${r.short}—${info(s, to).short} 铁路（${customRailCount(s, p)}/${s.rules.customRailCap ?? 6}）。`, p);
      s.events.push({ type: 'buildRail', id, to, p });
    } else if (a.type === 'build') {
      s.level[id]++; s.builtRound[id] = s.round; st.build++;
      addLog(s, `${PNAME[p]}建设了 ${r.short}，防御等级 → ${s.level[id]}。`, p);
      s.events.push({ type: 'build', id, p });
    } else if (a.type === 'scout') {
      s.players[p].seen[id] = { level: s.level[id], round: s.round };
      st.scout++;
      addLog(s, `${PNAME[p]}侦察了 ${r.short}：防御等级 ${s.level[id]}，地形 ${TERRAIN_NAME[r.terrain]}。`, p);
      res.level = s.level[id];
    } else if (a.type === 'attack') {
      st.attack++;
      s.players[p].attackedRound = s.round;
      const defender = s.owner[id];
      const atk = attackPower(s, p, id);
      const def = defensePower(s, id, s.level[id]);
      const rp = rarePierceFor(s, p, id, def);
      const finalDef = Math.max(0, def.total - rp.amt);
      if (rp.amt) { s.players[p].rarePierceRound = s.round; st.rarePierce = (st.rarePierce || 0) + 1; }
      if (atk.rail || def.rail) st.rail++;
      if (def.isolatedPenalty || def.persistentPenalty) st.isolationPenaltyDamage += (def.isolatedPenalty || 0) + (def.persistentPenalty || 0);
      s.attackedRound[id] = s.round;
      const win = atk.total > finalDef;
      const winNoRail = (atk.total - (atk.rail || 0)) > (finalDef - (def.rail || 0));
      const railDecisive = !!(atk.rail || def.rail) && (winNoRail !== win);
      if (railDecisive) st.railDecisive++;
      if (atk.siegeResisted) st.industrySiegeResisted++;
      res.battle = { atk: atk.total, def: finalDef, atkSupport: atk.support, atkRail: atk.rail || 0, atkNaval: atk.naval || 0, surround: atk.surround || 0, siege: atk.siege, supplySiege: atk.supplySiegeBonus || 0, siegeResisted: atk.siegeResisted || 0, rarePierce: rp.amt, rarePierceFrom: rp.from, rarePierceParts: rp.parts || [], defSupport: def.support, defRail: def.rail || 0, defNaval: def.naval || 0, terrain: def.terrain, level: def.level, isolated: !!def.isolated, persistent: !!def.persistent, isolationRounds: def.isolatedRounds || 0, isolationPenalty: def.isolatedPenalty || 0, persistentPenalty: def.persistentPenalty || 0, latePenalty: def.latePenalty || 0, win, railDecisive };
      s.players[p].seen[id] = { level: s.level[id], round: s.round };
      const rpTxt = rp.amt ? ` - 💎稀土破甲 ${rp.amt}（${rp.parts.join('、')}）` : '';
      const detail = s.rules.city
        ? (s.rules.cityDefenseLayers
          ? `攻击 ${atk.total}（基础 ${s.rules.cityAtkBase} + 交通支援 ${atk.support}${atk.rail ? '（含铁路 '+atk.rail+'）' : ''}${atk.naval ? '（含海运 '+atk.naval+'）' : ''}${atk.surround ? '+包围' + atk.surround : ''}${atk.baseSiege ? '+围攻' + atk.baseSiege : ''}${atk.supplySiegeBonus ? '+孤立围攻' + atk.supplySiegeBonus : ''}${atk.siegeResisted ? '（工业抵抗 '+atk.siegeResisted+'）' : ''}${atk.campaignAtk ? '+战局' + atk.campaignAtk : ''}${atk.prepAtk ? '+整军' + atk.prepAtk : ''}） vs 防御 ${finalDef}（基础 ${s.rules.cityDefBase} + 天然 ${def.terrain}${def.barrier ? ' + 屏障 ' + def.barrier : ''} + 工事 ${def.level}${def.steelDef ? ' + ⚙钢铁 ' + def.steelDef : ''} + 支援 ${def.support}${def.mobilized ? ' + 动员 ' + def.mobilized : ''}${def.isolatedPenalty ? ' - 补给中断 ' + def.isolatedPenalty : ''}${def.persistentPenalty ? ' - 持续孤立 ' + def.persistentPenalty : ''}${def.latePenalty ? ' - 长期孤立 ' + def.latePenalty : ''}${rpTxt}）`
          : `攻击 ${atk.total}（基础 ${s.rules.cityAtkBase} + 交通支援 ${atk.support}${atk.rail ? '（含铁路 '+atk.rail+'）' : ''}${atk.naval ? '（含海运 '+atk.naval+'）' : ''}${atk.surround ? '+包围' + atk.surround : ''}${atk.siege ? '+围攻' + atk.siege : ''}${atk.campaignAtk ? '+战局' + atk.campaignAtk : ''}${atk.prepAtk ? '+整军' + atk.prepAtk : ''}） vs 防御 ${finalDef}（基础 ${s.rules.cityDefBase} + 天然 ${def.terrain}${def.barrier ? ' + 屏障 ' + def.barrier : ''} + 工事 ${def.level}${def.steelDef ? ' + ⚙钢铁 ' + def.steelDef : ''} + 支援 ${def.support}${def.rail ? '（含铁路 '+def.rail+'）' : ''}${def.naval ? '（含海运 '+def.naval+'）' : ''}${s.rules.cityDefBonusCap < 6 ? '，加成上限 +' + s.rules.cityDefBonusCap : ''}${rpTxt}）`)
        : `攻击 ${atk.total}（基础${s.rules.baseAtk}+支援${atk.support}${atk.siege ? '+围攻' + atk.siege : ''}${atk.campaignAtk ? '+战局' + atk.campaignAtk : ''}${atk.prepAtk ? '+整军' + atk.prepAtk : ''}） vs 防御 ${finalDef}（基础${s.rules.baseDef}+等级${def.level}+地形${def.terrain}+支援${def.support}）`;
      if (win) {
        if (atk.prepAtk > 0) s.players[p].prep = 0;
        reliefCapture(s,p,id,defender);
        shift(s,defender,p,-18,-6);
        st.attackWin++;
        if (def.isolated) st.isolatedCaptured++;
        const wasCapital = s.players[defender].capital === id;
        const reliefTargets = captureMerit(s,p,id,defender,wasCapital);
        const lootStatus = industryLootReady(s, id);
        // Forward detachments have stores for the capture turn and the next turn.
        if (s.campaign && !hasSuppliedNeighbor(s, id, p) && (resistanceAt(s,id) === p || (s.foreign ? march(s,p,id) > 0 : s.g.nb[id].some(n => isAllied(s,p,s.owner[n]) && s.supplied[n])))) {
          s.outposts[id] = { by: p, until: s.round + 1 };
        }
        decapitateTheater(s, defender, id, p);
        s.owner[id] = p; s.level[id] = Math.max(0, s.level[id] - 1);
        if (s.rules.story) { if (!s.storyFreshCapture) s.storyFreshCapture = {}; s.storyFreshCapture[id] = s.round; }
        delete s.mobilized[id];
        delete s.isolatedSince[id];
        if (lootStatus && lootStatus.ready) {
          const steal = Math.min(s.players[defender].gold, s.rules.industryLootSteal || 2);
          s.players[defender].gold -= steal;
          const gain = s.rules.industryLootGold || 3;
          s.players[p].gold = Math.min(s.rules.goldCap, s.players[p].gold + gain);
          s.lootedRound[id] = s.round;
          let indLost = 0;
          if (s.rules.industryLootDamage && s.fac[id] && (s.fac[id].ind || 0) > 0) {
            s.fac[id].ind = Math.max(0, s.fac[id].ind - s.rules.industryLootDamage);
            indLost = s.rules.industryLootDamage;
          }
          st.industryLoot++; st.industryLootGold += gain;
          res.loot = { gain, steal, indLost };
          addLog(s, `${PNAME[p]}攻占敌方工业中心 ${r.short}，战时缴获 +${gain} 金币（敌方 −${steal} 金${indLost ? '，工业化受损 −' + indLost : ''}；冷却 ${s.rules.industryLootCooldown || 5} 回合）。`);
        }
        const brokenRail = damageRailAt(s, id);
        if (brokenRail.length) {
          st.railDamage += brokenRail.length;
          addLog(s, `${PNAME[p]}攻占 ${r.short}，${brokenRail.length} 段铁路因战损中断。`, p);
        }
        delete s.siege[id];
        s.players[p].seen[id] = { level: s.level[id], round: s.round };
        addLog(s, `${PNAME[p]}进攻 ${r.short} 成功！`);
        addLog(s, detail, p);
        award(s, p, id);
        s.events.push({ type: 'capture', id, p, from: defender });
        if (wasCapital) {
          if (!s.rules.story) {
            s.players[p].s3 += s.rules.pointsCapitalCapture;
            s.players[defender].s3 -= s.rules.pointsCapitalLoss;
          }
          s.players[defender].capital = null;
          s.players[defender].pendingCapital = true;
          addLog(s, `${PNAME[p]}攻陷了${PNAME[defender]}首都 ${r.short}！${s.rules.story ? '' : `${PNAME[p]} +${s.rules.pointsCapitalCapture} 分，${PNAME[defender]} −${s.rules.pointsCapitalLoss} 分。`}`);
          if (s.rules.story) storyCapitalHit(s, defender, p);
          if (s.phase === 'playing' && !s.players[defender].out) {
            const chain = s.storyCapitalChains && s.storyCapitalChains[defender];
            if (Array.isArray(chain) && chain.length) {
              const curIdx = chain.indexOf(id);
              const startIdx = curIdx >= 0 ? curIdx + 1 : 0;
              let nextCap = null;
              for (let i = startIdx; i < chain.length; i++) {
                if (s.owner[chain[i]] === defender) { nextCap = chain[i]; break; }
              }
              if (nextCap) {
                s.players[defender].capital = nextCap;
                s.players[defender].pendingCapital = false;
                if (s.mustChoose === defender) s.mustChoose = null;
                addLog(s, `${PNAME[defender]}按预定顺序迁都 ${info(s, nextCap).short}。`);
              }
            }
          }
        }
        if (s.rules.story && storyIsA(s)) {
          const orig = s.startOwned && s.startOwned[id];
          const wasDynCore = isStoryDynamicCoreOf(s, defender, id);
          if (!s.storyCore) s.storyCore = {};
          delete s.storyCore[id];
          if (orig === p) storyCityCaptureA(s, p, id, defender, 'recover', wasCapital);
          else if (!wasCapital && (orig === defender || wasDynCore)) storyCityCaptureA(s, defender, id, p, 'loss', wasCapital);
          else if (!wasCapital && !(s.storyScorch && s.storyScorch[id])) {
            if (!s.storyFlipCount) s.storyFlipCount = {};
            s.storyFlipCount[id] = (s.storyFlipCount[id] || 0) + 1;
            maybeScorchCity(s, id);
          }
        }
        recomputeSupply(s);
        for (const x of reliefTargets || []) if (s.supplied[x] && isAllied(s,p,s.owner[x])) {
          s.politics.seen['relief|'+x] = true;
          s.politics.merit[p].relief++;
          s.politics.merit[p].points += 5;
        }
        if (s.phase === 'playing' && !s.players[defender].out && territory(s, defender) === 0) {
          if (s.order.length > 2) eliminatePlayer(s, defender);
          else finish(s, p, `${PNAME[defender]}失去全部领土`);
        }
      } else {
        if (s.rules.siege) {
          const prev = s.siege[id];
          const stacks = prev && sameSiegeCamp(s, p, prev.by) && prev.round < s.round ? Math.min(3, (prev.stacks || 1) + 1) : 1;
          s.siege[id] = { by: p, round: s.round, stacks };
        }
        addLog(s, `${PNAME[p]}进攻 ${r.short} 失败。`);
        addLog(s, detail, p);
        s.events.push({ type: 'repelled', id, p });
        // 防守方在自己的视角里也能知道对方的攻击力（战斗结果公开）
        addLog(s, `（战报）攻击 ${atk.total} < 防御 ${def.total}，防守成功。`, defender);
      }
    }
    bumpVer(s);
    if (s.phase === 'playing' && s.players[p].ap <= 0 && !canRally(s, p)) res.autoEnd = true;
    return res;
  }

  function chooseCapital(s, p, id) {
    if (s.phase !== 'playing' || s.mustChoose !== p) return { ok: false, msg: '当前不需要选择首都' };
    if (s.owner[id] !== p) return { ok: false, msg: '新首都必须是己方已有领土' };
    const initial = !!s.players[p].initialCapital;
    s.players[p].capital = id; s.players[p].pendingCapital = false; s.players[p].initialCapital = false; s.mustChoose = null;
    recomputeSupply(s);
    addLog(s, `${PNAME[p]}${initial ? '定都' : '迁都'} ${info(s, id).short}。`);
    return { ok: true };
  }

  // ------------------------------------------------------------------ 回合
  /** 行动结束时剩余 AP 自动折算的金币；受单次上限与金币上限约束。 */
  function endPhaseGain(s, p) {
    const pl = s.players[p];
    if (!pl) return { ap: 0, gold: 0 };
    const ap = Math.max(0, pl.ap || 0);
    const per = s.rules.leftoverApGold ?? 2;
    const cap = s.rules.leftoverApGoldCap ?? 6;
    const raw = Math.min(cap, ap * per);
    const gold = Math.max(0, Math.min(raw, (s.rules.goldCap ?? Infinity) - pl.gold));
    return { ap, gold };
  }
  function endPhase(s, p) {
    if (s.phase !== 'playing' || s.current !== p) return { ok: false, msg: '现在不是你的行动阶段' };
    if (s.surrender) return { ok: false, msg: '投降表决进行中' };
    if (s.allianceOffer) return { ok: false, msg: '结盟请求等待回应' };
    if (s.diploOffer) return { ok: false, msg: '外交请求等待回应' };
    if (s.mustChoose === p) return { ok: false, msg: '请先选择首都' };
    bumpVer(s);
    if (s.players[p].ap === s.rules.ap) s.stats[p].idle++;
    const endGain = endPhaseGain(s, p);
    if (endGain.gold > 0) {
      s.players[p].gold += endGain.gold;
      addLog(s, `${PNAME[p]}余力屯田：剩余 ${endGain.ap} AP 折算 +${endGain.gold} 金。`);
    }
    s.players[p].ap = 0;
    // 围攻标记：持续到发起方（或同轮尚可接力进攻的联军/宗藩伙伴）行动阶段结束
    for (const id of Object.keys(s.siege)) {
      const sg = s.siege[id];
      if (!sg) continue;
      if (sg.round < s.round - 1) { delete s.siege[id]; continue; }
      if (sg.by === p && sg.round < s.round) {
        const hasPendingAlly = s.order.slice(s.order.indexOf(p) + 1).some((ally) => sameSiegeCamp(s, ally, sg.by) && hasAttackSource(s, id, ally));
        if (!hasPendingAlly) delete s.siege[id];
      }
    }
    if (p === s.last) {
      settle(s);
      if (s.phase === 'playing') { s.round++; if (s.campaign) recomputeSupply(s); s.current = s.first; beginPhase(s); addLog(s, `第 ${s.round} 回合开始，${PNAME[s.current]}行动。`); }
    } else {
      const idx = s.order.indexOf(p);
      s.current = s.order[idx + 1];
      beginPhase(s);
    }
    return { ok: true };
  }

  function provinceControl(s, p) {
    const out = [];
    for (const pr of Object.values(s.g.provinces)) {
      if (!pr.controllable) continue;
      let n = 0;
      for (const id of pr.ids) if (s.owner[id] === p && s.supplied[id]) n++;
      if (n * 100 >= s.rules.provinceRatio * 100 * pr.ids.length - 1e-9) out.push(pr.id);
    }
    return out;
  }
  function provinceProgress(s, p, pid) {
    const pr = s.g.provinces[pid]; let n = 0;
    for (const id of pr.ids) if (s.owner[id] === p && s.supplied[id]) n++;
    return { own: n, total: pr.ids.length, need: Math.ceil(s.rules.provinceRatio * pr.ids.length - 1e-9) };
  }

  function zoneMembers(s, z) { return z.members.filter((id) => s.g.idSet.has(id)); }
  function zoneProgress(s, p, z) {
    const m = zoneMembers(s, z); let n = 0;
    for (const id of m) if (s.owner[id] === p && s.supplied[id]) n++;
    return { own: n, total: m.length, need: Math.ceil(s.rules.zoneRatio * m.length - 1e-9) };
  }
  function campaignRate(s, id) {
    const c = s.campaign;
    if (!c) return 100;
    if (c.political[s.owner[id]] === id) return 25;
    if (resistanceAt(s, id)) return 0;
    return eraWeights[c.era]?.[info(s, id).prov.slice(0, 2)] ?? 100;
  }
  function cityIncome(s, p) {
    const pl = s.players[p]; let out = 0, com = 0;
    let weight = 0, count = 0;
    for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id]) {
      out += cityOutput(s, id);
      if (hasTrait(s, id, 'commercial')) com += 2;
      weight += campaignRate(s, id); count++;
    }
    const ml = s.rules.marketLink ? marketLinkInfo(s, p) : null;
    const marketGold = ml ? ml.gold : 0;
    const thDelta = s.rules.theaters ? theaterIncomeDelta(s, p) : { upkeep: 0, surplus: 0, net: 0 };
    const R = pl.controlled.length * s.rules.provinceGold + com + marketGold + thDelta.surplus;
    // Apply the regional mean after the output cap so large empires still feel it.
    const variable = Math.min(s.rules.cityOutputCap, out) + R;
    const adjustment = count ? Math.round(variable * (weight / (100 * count) - 1)) : 0;
    const base = s.rules.cityBaseIncome + variable + (pl.capital ? s.rules.capitalIncome : 0) - thDelta.upkeep;
    const austerity = s.round <= s.campaign?.austerity[p];
    const raw = Math.max(0, austerity ? Math.min(12, Math.floor((base + adjustment) * 0.65)) : base + adjustment);
    return { income: Math.min(s.rules.cityIncomeCap, raw), adjustment: raw - base, output: out, raw, marketGold, marketPairs: ml ? ml.pairs : 0, theaterUpkeep: thDelta.upkeep, theaterSurplus: thDelta.surplus };
  }
  function settle(s) {
    settleRelations(s);
    if (!s.foreign && s.opinion) {
      for (const key of Object.keys(s.opinion)) {
        const val = s.opinion[key];
        if (!val) { delete s.opinion[key]; continue; }
        const next = val > 0 ? Math.max(0, val - 2) : Math.min(0, val + 2);
        if (!next) delete s.opinion[key]; else s.opinion[key] = next;
      }
    }
    recomputeSupply(s);
    if (s.rules.theaters && s.theaterParalysis) {
      for (const p of Object.keys(s.theaterParalysis)) {
        s.theaterParalysis[p] = (s.theaterParalysis[p] || []).filter((rec) => rec && rec.until > s.round);
      }
    }
    if (s.rules.strategicCap) for (const p of s.order) { s.players[p].s3 += Math.min(s.rules.strategicCap, s.stratPending[p]); s.stratPending[p] = 0; }
    for (const p of s.order) {
      const pl = s.players[p];
      for (const id of s.g.ids) if (s.owner[id] === p && isPersistentIsolation(s, id)) s.stats[p].persistentIsolationRounds++;
      pl.controlled = provinceControl(s, p);
      if (s.rules.city) {
        const ci = cityIncome(s, p);
        pl.income = ci.income; pl.rawIncome = ci.raw; pl.output = ci.output;
        pl.incomeTotal = (pl.incomeTotal || 0) + ci.income;
        pl.gold = Math.min(s.rules.goldCap, pl.gold + ci.income);
      if (s.rules.frenzy && pl.gold > s.rules.frenzyTaxFree) {
        const tax = Math.ceil((pl.gold - s.rules.frenzyTaxFree) * s.rules.frenzyTaxRate);
        pl.gold -= tax; pl.hoardTax = tax;
        if (tax >= 2) addLog(s, `${PNAME[p]}囤积金币过多，损耗 ${tax} 金币（超过 ${s.rules.frenzyTaxFree} 的部分每回合损耗 ${Math.round(s.rules.frenzyTaxRate * 100)}%）。`, p);
      } else pl.hoardTax = 0;
        if (s.rules.story) {
          pl.zones = [];
          if (s.rules.marketLink) s.stats[p].marketPairRounds += marketLinkInfo(s, p).pairs;
          continue;
        }
        let pts = (s.rules.provinceScoreCap ? Math.min(pl.controlled.length, s.rules.provinceScoreCap) : pl.controlled.length) * s.rules.provinceScore;
        // 区域中心：每个已控制省份每回合最多额外 +1
        for (const pid of pl.controlled) if (s.g.provinces[pid].ids.some((id) => s.owner[id] === p && s.supplied[id] && hasTrait(s, id, 'regional'))) pts += 1;
        // 战略区域
        pl.zones = [];
        for (const z of (s.g.data.zones || [])) { const zp = zoneProgress(s, p, z); if (zp.total >= 2 && zp.own >= zp.need) { pl.zones.push(z.id); pts += s.rules.zonePoints; } }
        if (s.rules.zoneCap && pl.zones.length > s.rules.zoneCap) pts -= (pl.zones.length - s.rules.zoneCap) * s.rules.zonePoints;
        if (s.rules.regionScoreCap) pts = Math.min(pts, s.rules.regionScoreCap);
        pl.s2 += pts;
        // 政治中心：+1 战略积分
        if (!s.rules.politicalEvery || s.round % s.rules.politicalEvery === 0) {
          let gain = 0;
          for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id] && hasTrait(s, id, 'political')) gain += s.rules.politicalS3;
          if (s.rules.politicalCap) gain = Math.min(gain, Math.max(0, s.rules.politicalCap - s.polGain[p]));
          s.polGain[p] += gain; pl.s3 += gain;
        }
        if (s.rules.marketLink) {
          const ml = marketLinkInfo(s, p);
          s.stats[p].marketPairRounds += ml.pairs;
          if (ml.score) pl.s3 += ml.score;
        }
        if (s.rules.resources) {
          const re = resourceEffects(s, p);
          if (re.rareScoreBonus) pl.s3 += re.rareScoreBonus;
        }
        continue;
      }
      const terr = territory(s, p);
      const income = s.rules.baseIncome + Math.min(terr, s.rules.territoryIncomeCap) + (pl.capital ? s.rules.capitalIncome : 0) + pl.controlled.length * s.rules.provinceGold;
      pl.income = income;
      pl.incomeTotal = (pl.incomeTotal || 0) + income;
      pl.gold = Math.min(s.rules.goldCap, pl.gold + income);
      pl.s2 += pl.controlled.length * s.rules.provinceScore;
    }
    for (const [vassal, suz] of Object.entries(s.vassalOf || {})) {
      if (!s.players[vassal] || !s.players[suz] || !s.order.includes(vassal) || !s.order.includes(suz)) continue;
      const income = Math.max(0, s.players[vassal].income || 0);
      const tax = Math.min(s.rules.vassalTaxCap ?? 4, Math.floor(income * taxRate(s,vassal)));
      if (tax <= 0) continue;
      const paid = Math.min(tax, s.players[vassal].gold);
      if (paid <= 0) continue;
      s.players[vassal].gold -= paid;
      s.players[suz].gold = Math.min(s.rules.goldCap, s.players[suz].gold + paid);
      addLog(s, `${PNAME[vassal]}向宗主${PNAME[suz]}缴纳 ${paid} 金贡赋。`);
    }
    for (const pact of (s.pacts || [])) {
      if (pact.type !== 'marriage' || pact.until < s.round) continue;
      for (const p of [pact.a, pact.b]) {
        if (!s.players[p] || !s.order.includes(p)) continue;
        s.players[p].gold = Math.min(s.rules.goldCap, s.players[p].gold + (s.rules.marriageIncome ?? 1));
      }
    }
    resolveIsolationCollapse(s);
    if (s.phase === 'playing' && s.rules.story) storySettle(s);
    addLog(s, `第 ${s.round} 回合结算：` + s.order.map((p) => `${PNAME[p]} +${s.players[p].income} 金币（控制 ${s.players[p].controlled.length} 省）`).join('，') + '。');
    if (s.phase === 'playing') checkVictory(s);
  }

  function storyDistance(s, from, to) {
    if (!from || !to) return 99;
    if (from === to) return 0;
    const seen = new Set([from]); const q = [from]; let d = 0;
    while (q.length) {
      d++;
      const n = q.length;
      for (let i = 0; i < n; i++) {
        const c = q.shift();
        for (const nb of s.g.nb[c]) {
          if (seen.has(nb)) continue;
          if (nb === to) return d;
          seen.add(nb); q.push(nb);
        }
      }
    }
    return 99;
  }
  function storyKeyValue(s, id) {
    const r = info(s, id);
    if (!r) return 0;
    if (r.res || r.hub) return 3;
    if (r.provCap) return 2;
    return 0;
  }
  function storyStartCount(s, p) {
    let n = 0;
    for (const id of s.g.ids) if (s.startOwned && s.startOwned[id] === p) n++;
    return n;
  }
  function storySuppliedCount(s, p) {
    let n = 0;
    for (const id of s.g.ids) {
      if (s.owner[id] === p && s.supplied[id] && !isStoryScorched(s, id)) n++;
    }
    return n;
  }
  function storyNewKeyCount(s, p) {
    let n = 0;
    for (const id of s.g.ids) {
      if (s.startOwned && s.startOwned[id] === p) continue;
      if (s.owner[id] === p && s.supplied[id] && !isStoryScorched(s, id) && storyKeyValue(s, id) > 0) n++;
    }
    return n;
  }
  function storyApplyExpansionRecovery(s) {
    if (s.storyFinalDuel || s.storyLateExhaust) return;
    const recovery = s.rules.storyExpansionRecovery ?? 2;
    const ratio = s.rules.storyExpansionRatio ?? 1.3;
    if (!recovery || ratio <= 1) return;
    for (const p of s.order.slice()) {
      const start = storyStartCount(s, p);
      if (!start) continue;
      const current = storySuppliedCount(s, p);
      if (current < start * ratio || (s.epoch[p] ?? 100) <= 0 || (s.epoch[p] ?? 100) >= 100) continue;
      const gain = Math.min(recovery, 100 - (s.epoch[p] ?? 100));
      s.epoch[p] += gain;
      addLog(s, `${PNAME[p]}开疆中兴：正常补给领土 ${current}/${start}（≥${ratio}），世祚 +${gain} → ${s.epoch[p]}。`);
    }
  }
  function storyIsA(s) { return s.rules.storyVariant === 'a'; }
  function storyRecordChange(s, p, kind) {
    if (!s.storyRoundChanges || s.storyRoundChanges.round !== s.round) {
      s.storyRoundChanges = { round: s.round, lost: {}, gained: {} };
    }
    const c = s.storyRoundChanges;
    c[kind][p] = (c[kind][p] || 0) + 1;
  }
  function storyFlipFactor(s, index) {
    const steps = Math.max(1, s.rules.storyFlipDecaySteps ?? 8);
    if (index >= steps) return 0;
    const t = Math.max(0, 1 - index / steps);
    return Math.pow(t, s.rules.storyFlipDecayPower ?? 2);
  }
  function storyCityValueA(s, owner, id, stage) {
    const base = storyKeyValue(s, id) > 0
      ? (s.rules.storyKeyLossA ?? 5)
      : Math.max(1, 4 - Math.min(3, storyDistance(s, id, s.startCapitals && s.startCapitals[owner])));
    const k = stage == null ? (s.storyFlipCount && s.storyFlipCount[id]) || 0 : stage;
    return Math.max(0, Math.round(base * storyFlipFactor(s, k)));
  }
  function isStoryAnyCapital(s, id) {
    return Object.keys(s.players || {}).some((p) => s.players[p] && s.players[p].capital === id);
  }
  function isStoryDynamicCoreOf(s, p, id) {
    const c = s.storyCore && s.storyCore[id];
    const need = s.rules.storyCoreRounds ?? 3;
    return !!(c && c.owner === p && c.streak >= need);
  }
  function isStoryScorched(s, id) {
    return !!(s.storyScorch && s.storyScorch[id]);
  }
  function maybeScorchCity(s, id) {
    if (!storyIsA(s) || isStoryAnyCapital(s, id)) return;
    if (s.storyScorch && s.storyScorch[id]) return;
    const need = s.rules.storyScorchFlips ?? 3;
    const count = (s.storyFlipCount && s.storyFlipCount[id]) || 0;
    if (count >= need) {
      const rounds = s.rules.storyScorchRounds ?? 5;
      const lastOwner = s.owner[id] || null;
      if (!s.storyScorch) s.storyScorch = {};
      s.storyScorch[id] = { until: s.round + rounds, owner: lastOwner };
      if (lastOwner) s.owner[id] = null;
      delete s.storyCore[id];
      addLog(s, `${info(s, id).short} 反复易手，进入临时不可用状态（💀 ${rounds} 回合后归还${lastOwner ? PNAME[lastOwner] : '中立'}）。`);
    }
  }
  function storyCityCaptureA(s, owner, id, by, kind, wasCapital) {
    if (!storyIsA(s) || !s.players[owner]) return;
    if (!s.storyFlipCount) s.storyFlipCount = {};
    const losses = s.storyFlipCount[id] || 0;
    const stage = kind === 'loss' ? losses : Math.max(0, losses - 1);
    const scorched = isStoryScorched(s, id);
    const value = scorched ? 0 : storyCityValueA(s, owner, id, stage);
    const note = scorched ? '（焦土，世祚不变）' : (value > 0 ? '' : '（反复易手，世祚不再变化）');
    const isOrig = s.startOwned && s.startOwned[id] === owner;
    const label = isOrig ? '原属' : '核心';
    if (kind === 'loss') {
      s.epoch[owner] = Math.max(0, (s.epoch[owner] ?? 100) - value);
      s.storyLossRound[owner] = s.round;
      storyRecordChange(s, owner, 'lost');
      s.storyFlipCount[id] = losses + 1;
      addLog(s, `${PNAME[by]}攻占${PNAME[owner]}${label}${info(s, id).short}，${PNAME[owner]}世祚 −${value}，剩余 ${s.epoch[owner]}${note}。`);
      if (!wasCapital) maybeScorchCity(s, id);
      if (s.epoch[owner] <= 0) storyEliminate(s, owner, '失地');
    } else if (kind === 'recover') {
      s.epoch[owner] = Math.min(100, (s.epoch[owner] ?? 100) + value);
      storyRecordChange(s, owner, 'gained');
      addLog(s, `${PNAME[owner]}收复${label}${info(s, id).short}，世祚 +${value}，当前 ${s.epoch[owner]}${note}。`);
    }
  }
  function storyIsFinalDuel(s) {
    if (!s.rules.story || s.rules.storyRoundLimit || s.order.length !== 2) return false;
    const initial = Object.keys(s.players).length;
    if (initial >= 3) return true;
    return s.round >= (s.rules.storyFinalDuelTwoStartRound ?? 50);
  }
  function storyIsLateExhaust(s) {
    if (!s.rules.story || s.rules.storyRoundLimit || s.order.length < 3) return false;
    return s.round >= (s.rules.storyLateExhaustFrom ?? 50);
  }
  function storyDominanceLoss(s) {
    const base = s.rules.storyDominanceLoss ?? 1;
    const step = s.rules.storyDominanceLossStep ?? 1;
    const every = s.rules.storyDominanceLossEvery ?? 4;
    const max = s.rules.storyDominanceLossMax ?? 5;
    const need = s.rules.storyDominanceRounds ?? 6;
    const streak = s.storyDominantStreak || 0;
    return Math.min(max, base + Math.floor(Math.max(0, streak - need) / every) * step);
  }
  function storySettleA(s) {
    // 1) 焦土到期：归还给最后占领方
    if (s.storyScorch) {
      let changed = 0;
      for (const id of Object.keys(s.storyScorch)) {
        const sc = s.storyScorch[id];
        if (!sc || s.round < sc.until) continue;
        const lastOwner = sc.owner;
        delete s.storyScorch[id];
        if (s.storyFlipCount) delete s.storyFlipCount[id];
        if (s.storyCore) delete s.storyCore[id];
        if (!isStoryAnyCapital(s, id)) {
          if (lastOwner && s.players[lastOwner] && !s.players[lastOwner].out) {
            s.owner[id] = lastOwner;
            s.claimed[id] = true;
            changed++;
            addLog(s, `${info(s, id).short} 焦土化满 ${s.rules.storyScorchRounds ?? 5} 回合，归还 ${PNAME[lastOwner]}。`);
          } else {
            s.owner[id] = null;
            changed++;
            addLog(s, `${info(s, id).short} 焦土化满 ${s.rules.storyScorchRounds ?? 5} 回合，最后占领方已出局，恢复中立。`);
          }
        }
      }
      if (changed > 0) recomputeSupply(s);
    }
    // 2) 动态核心：非焦土且当前所有者连续占领并正常补给满 3 回合后获得核心，失守后重置
    if (!s.storyCore) s.storyCore = {};
    const coreNeed = s.rules.storyCoreRounds ?? 3;
    for (const id of s.g.ids) {
      if (isStoryScorched(s, id)) { delete s.storyCore[id]; continue; }
      const o = s.owner[id];
      if (!o || !s.supplied[id]) { delete s.storyCore[id]; continue; }
      const prev = s.storyCore[id];
      if (prev && prev.owner === o) prev.streak++;
      else s.storyCore[id] = { owner: o, streak: 1 };
    }
    // 3) 重镇压制（原属重镇且非焦土；按开局原属重镇数给予豁免，上限 3；迁都免疫期内不压制）
    const underPressure = {};
    for (const p of s.order.slice()) {
      if (s.storyKeyImmunity && s.storyKeyImmunity[p] && s.round < s.storyKeyImmunity[p]) continue;
      let keyCount = 0, startKeys = 0;
      for (const id of s.g.ids) {
        if (s.startOwned[id] !== p || storyKeyValue(s, id) <= 0) continue;
        startKeys++;
        if (isStoryScorched(s, id)) continue;
        const o = s.owner[id];
        if (o && o !== p && s.supplied[id]) keyCount++;
      }
      const exempt = Math.floor(startKeys / (s.rules.storyKeyExemptionEvery ?? 15));
      const newKeyCredit = s.rules.storyNewKeyOffset === false ? 0 : storyNewKeyCount(s, p);
      const pressure = Math.min(s.rules.storyKeyCapA ?? 3, Math.max(0, keyCount - exempt - newKeyCredit) * (s.rules.storyKeyPressureA ?? 1));
      if (!pressure) continue;
      underPressure[p] = true;
      s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - pressure);
      addLog(s, `${PNAME[p]}回合结算：重镇压制 −${pressure}，世祚 → ${s.epoch[p]}。`);
    }
    // 4) 天命所归：全图 65% 且达到第二名 1.8 倍，连续 6 回合；落后方从 −1 起每 4 回合加深，最高 −5
    const mapTotal = s.g.ids.length;
    if (mapTotal > 0 && s.order.length >= 3) {
      const supCnt = {};
      for (const p of s.order) supCnt[p] = 0;
      for (const id of s.g.ids) {
        const o = s.owner[id];
        if (o && supCnt[o] != null && s.supplied[id] && !isStoryScorched(s, id)) supCnt[o]++;
      }
      const ranked = s.order.slice().sort((a, b) => supCnt[b] - supCnt[a]);
      const top = ranked[0], second = ranked[1];
      const topN = supCnt[top], secN = supCnt[second];
      const share = s.rules.storyDominanceShare ?? 0.65;
      const ratio = s.rules.storyDominanceRatio ?? 1.8;
      const isDom = topN > secN && topN / mapTotal >= share && secN > 0 && topN >= secN * ratio;
      if (isDom) {
        if (s.storyDominantWho === top) s.storyDominantStreak = (s.storyDominantStreak || 0) + 1;
        else { s.storyDominantWho = top; s.storyDominantStreak = 1; }
      } else {
        s.storyDominantWho = null; s.storyDominantStreak = 0;
      }
      const needRounds = s.rules.storyDominanceRounds ?? 6;
      if (s.storyDominantWho && s.storyDominantStreak >= needRounds) {
        const dLoss = storyDominanceLoss(s);
        if (s.storyDominantStreak === needRounds) {
          addLog(s, `天命所归：${PNAME[s.storyDominantWho]}连续 ${s.storyDominantStreak} 回合主导，所有落后方每回合 −${dLoss} 且不能稳局。`);
        }
        for (const p of s.order.slice()) {
          if (p === s.storyDominantWho || sameGroup(s,p,s.storyDominantWho)) continue;
          underPressure[p] = true;
          s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - dLoss);
          addLog(s, `${PNAME[p]}回合结算：天命所归（${PNAME[s.storyDominantWho]}连续 ${s.storyDominantStreak} 回合主导） −${dLoss}，世祚 → ${s.epoch[p]}。`);
        }
      }
    }
    // 5) 有条件稳局：本回合无原属/动态核心净失城且未受重镇/大势压制时 +2（上限 80）
    const changes = s.storyRoundChanges;
    for (const p of s.order.slice()) {
      if (s.storyFinalDuel || s.storyLateExhaust) break;
      const netLoss = changes && changes.round === s.round
        ? ((changes.lost[p] || 0) - (changes.gained[p] || 0)) : 0;
      if (s.epoch[p] <= 0 || netLoss > 0 || underPressure[p]) continue;
      const cap = s.rules.storyStabilityCapA ?? 80;
      if ((s.epoch[p] ?? 100) >= cap) continue;
      const gain = Math.min(s.rules.storyStabilityA ?? 2, cap - (s.epoch[p] ?? 100));
      if (gain <= 0) continue;
      s.epoch[p] += gain;
      addLog(s, `${PNAME[p]}本回合稳住防线，世祚 +${gain}，当前 ${s.epoch[p]}。`);
    }
    storyApplyExpansionRecovery(s);
    const allZero = s.order.length > 0 && s.order.every((p) => s.epoch[p] <= 0);
    if (allZero) {
      for (const p of s.order.slice()) {
        s.epoch[p] = 0; s.players[p].out = true; s.players[p].capital = null; s.players[p].pendingCapital = false;
        if (!s.storyOut.includes(p)) s.storyOut.push(p);
        clearDiplomacyFor(s, p);
        for (const id of s.g.ids) if (s.owner[id] === p) neutralizeCity(s, id);
      }
      s.order = [];
      finish(s, 'draw', '所有势力在同一回合世祚归零');
      return;
    }
    for (const p of s.order.slice()) {
      if (s.epoch[p] > 0) continue;
      storyEliminate(s, p, '世祚归零');
      if (s.phase !== 'playing') return;
    }
  }
  function storyEliminate(s, p, reason) {
    if (!s.players[p] || s.players[p].out) return;
    const keepFinalBoard = s.order.length === 2;
    const grp = victoryGroup(s, p);
    const heir = (!keepFinalBoard && grp)
      ? grp.members
          .filter((m) => m !== p && s.order.includes(m) && !s.players[m]?.out)
          .sort((a, b) => territory(s, b) - territory(s, a) || (s.epoch[b] || 0) - (s.epoch[a] || 0))[0] || null
      : null;
    s.epoch[p] = 0;
    s.players[p].out = true;
    if (s.mustChoose === p) s.mustChoose = null;
    clearDiplomacyFor(s, p);
    if (!keepFinalBoard) {
      s.players[p].capital = null;
      s.players[p].pendingCapital = false;
      if (heir) {
        let taken = 0;
        for (const id of s.g.ids) {
          if (s.owner[id] !== p) continue;
          s.owner[id] = heir;
          delete s.isolatedSince[id];
          delete s.siege[id];
          delete s.mobilized[id];
          delete s.builtRound[id];
          delete s.attackedRound[id];
          if (s.storyCore) delete s.storyCore[id];
          taken++;
        }
        if (taken) addLog(s, `${PNAME[heir]}接管了阵亡友军${PNAME[p]}的 ${taken} 座城池。`);
      } else {
        for (const id of s.g.ids) if (s.owner[id] === p) neutralizeCity(s, id);
      }
    }
    if (!s.storyOut.includes(p)) s.storyOut.push(p);
    s.order = s.order.filter((x) => x !== p);
    enforceAllianceEligibility(s);
    s.first = s.order[0] || null;
    s.second = s.order[1] || null;
    s.last = s.order[s.order.length - 1] || null;
    s.lead = { who: null, count: 0 };
    addLog(s, `${PNAME[p]}世祚归零，退出对局。${reason ? '（' + reason + '）' : ''}`);
    if (!s.order.length) return finish(s, 'draw', '所有势力世祚归零');
    if (s.order.length === 1) return finish(s, s.order[0], '最后存活者');
    if (!s.order.includes(s.current)) s.current = s.order[0];
    recomputeSupply(s);
  }
  function storyCapitalHit(s, victim, by) {
    if (!s.rules.story || !s.players[victim] || s.players[victim].out) return;
    if (storyIsA(s)) {
      const loss = s.rules.storyCapitalLossA ?? 25;
      s.epoch[victim] = Math.max(0, (s.epoch[victim] ?? 100) - loss);
      s.storyLossRound[victim] = s.round;
      storyRecordChange(s, victim, 'lost');
      const first = !s.storyCapitalFallen[victim];
      if (first) {
        s.storyCapitalFallen[victim] = true;
        s.storyKeyImmunity[victim] = s.round + (s.rules.storyCapitalImmunityRounds ?? 2);
      }
      let gain = 0;
      if (by && by !== victim && s.players[by]) {
        const before = s.epoch[by] ?? 100;
        const want = s.rules.storyCapitalGainA ?? 10;
        s.epoch[by] = Math.min(100, before + want);
        gain = s.epoch[by] - before;
      }
      addLog(s, `${PNAME[by]}攻陷${PNAME[victim]}首都，${PNAME[victim]}世祚 −${loss}，剩余 ${s.epoch[victim]}${gain > 0 ? `；${PNAME[by]}世祚 +${gain}` : ''}。${first ? '（迁都稳局：2 回合内免重镇压制）' : ''}`);
      if (s.epoch[victim] <= 0) storyEliminate(s, victim, '首都陷落');
      return;
    }
    const loss = s.rules.storyCapitalLoss || 35;
    s.epoch[victim] = Math.max(0, (s.epoch[victim] ?? 100) - loss);
    addLog(s, `${PNAME[by]}攻陷${PNAME[victim]}首都，${PNAME[victim]}世祚 −${loss}，剩余 ${s.epoch[victim]}。`);
    if (s.epoch[victim] <= 0) storyEliminate(s, victim, '首都陷落');
  }
  function storySettleOld(s) {
    if (!s.rules.story) return;
    const details = new Map();
    const startOwned = s.startOwned || {};
    for (const p of s.order.slice()) {
      let totalWeight = 0, lostWeight = 0;
      for (const id of s.g.ids) {
        if (startOwned[id] !== p) continue;
        const dist = storyDistance(s, id, s.startCapitals && s.startCapitals[p]);
        const w = Math.max(1, 5 - Math.min(4, dist));
        totalWeight += w;
        if (s.owner[id] !== p) lostWeight += w;
      }
      const currentSupplied = storySuppliedCount(s, p);
      const startCount = storyStartCount(s, p);
      const newKeyCredit = s.rules.storyNewKeyOffset === false ? 0 : storyNewKeyCount(s, p);
      const lossPenalty = (s.rules.storyNetExemption !== false && startCount > 0 && currentSupplied >= startCount)
        ? 0
        : lostWeight > 0 && totalWeight > 0
          ? Math.max(1, Math.ceil((s.rules.storyLostScale || 30) * lostWeight / totalWeight)) : 0;
      let keyRaw = 0;
      for (const id of s.g.ids) {
        if (startOwned[id] !== p) continue;
        const o = s.owner[id];
        if (!o || o === p || !s.supplied[id]) continue;
        keyRaw += storyKeyValue(s, id);
      }
      const keyPenalty = Math.min(s.rules.storyKeyCap ?? 6, Math.max(0, keyRaw - newKeyCredit));
      details.set(p, { lossPenalty, keyPenalty });
    }
    for (const p of s.order.slice()) {
      const d = details.get(p); if (!d) continue;
      const penalty = d.lossPenalty + d.keyPenalty;
      if (!penalty) continue;
      s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - penalty);
      addLog(s, `${PNAME[p]}回合结算：失地 −${d.lossPenalty}、重镇 −${d.keyPenalty}，世祚 → ${s.epoch[p]}。`);
    }
    storyApplyExpansionRecovery(s);
    const allZero = s.order.length > 0 && s.order.every((p) => s.epoch[p] <= 0);
    if (allZero) {
      for (const p of s.order.slice()) {
        s.epoch[p] = 0;
        s.players[p].out = true;
        s.players[p].capital = null;
        s.players[p].pendingCapital = false;
        if (!s.storyOut.includes(p)) s.storyOut.push(p);
        clearDiplomacyFor(s, p);
        for (const id of s.g.ids) if (s.owner[id] === p) neutralizeCity(s, id);
      }
      s.order = [];
      finish(s, 'draw', '所有势力在同一回合世祚归零');
      return;
    }
    for (const p of s.order.slice()) {
      if (s.epoch[p] > 0) continue;
      storyEliminate(s, p, '世祚归零');
      if (s.phase !== 'playing') return;
    }
  }
  function storyFinalDuelAttrition(s) {
    if (!s.rules.story || s.phase !== 'playing' || !s.storyFinalDuel || s.order.length !== 2) return;
    for (const p of s.order.slice()) {
      s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - 1);
      addLog(s, `${PNAME[p]}终局消耗：世祚 −1，剩余 ${s.epoch[p]}。`);
    }
    if (s.order.every((p) => s.epoch[p] <= 0)) {
      for (const p of s.order.slice()) {
        s.epoch[p] = 0; s.players[p].out = true; s.players[p].capital = null; s.players[p].pendingCapital = false;
        if (!s.storyOut.includes(p)) s.storyOut.push(p);
        clearDiplomacyFor(s, p);
        for (const id of s.g.ids) if (s.owner[id] === p) neutralizeCity(s, id);
      }
      s.order = [];
      finish(s, 'draw', '终局消耗耗尽双方世祚');
      return;
    }
    for (const p of s.order.slice()) {
      if (s.epoch[p] > 0) continue;
      storyEliminate(s, p, '终局消耗');
      if (s.phase !== 'playing') return;
    }
  }
  function storyLateExhaustAttrition(s) {
    if (!s.rules.story || s.phase !== 'playing' || !s.storyLateExhaust || s.order.length < 3) return;
    for (const p of s.order.slice()) {
      s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - 1);
      addLog(s, `${PNAME[p]}天下疲敝：世祚 −1，剩余 ${s.epoch[p]}。`);
    }
    if (s.order.every((p) => s.epoch[p] <= 0)) {
      for (const p of s.order.slice()) {
        s.epoch[p] = 0; s.players[p].out = true; s.players[p].capital = null; s.players[p].pendingCapital = false;
        if (!s.storyOut.includes(p)) s.storyOut.push(p);
        clearDiplomacyFor(s, p);
        for (const id of s.g.ids) if (s.owner[id] === p) neutralizeCity(s, id);
      }
      s.order = [];
      finish(s, 'draw', '天下疲敝耗尽各方世祚');
      return;
    }
    for (const p of s.order.slice()) {
      if (s.epoch[p] > 0) continue;
      storyEliminate(s, p, '天下疲敝');
      if (s.phase !== 'playing') return;
    }
  }
  // Side objectives reward the position at the specified settlement, without ending the game.
  const campaignRewards = {
    hanzhong:'汉中守军防御永久 +1', navy:'本方跨海进攻费用 −2 金',
    xian:'解围军费 15 金', base:'新增一处敌后根据地',
    stores:'太原续粮 3 回合', corridor:'沈阳至葫芦岛沿线守军防御 +1',
    local:'绥远自治经费 8 金'
  };
  function rewardText(s,p) {
    return campaignRewards[s.campaign?.rewards?.[p]] || '整军 +1';
  }
  function payCampaign(s,p,amount) {
    const pl = s.players[p], key = 'due|' + p;
    const due = (s.foreign.events[key] || 0) + amount;
    const paid = Math.max(0,Math.min(s.rules.goldCap-pl.gold,due));
    pl.gold += paid;
    s.foreign.events[key] = due-paid;
  }
  function unlockBase(s,p) {
    const id = s.campaign.bases.find(i => !resistanceAt(s,i) && areLockedRivals(s,p,s.owner[i]));
    if (!id) return false;
    s.foreign.extraBases[id] = p;
    delete s.foreign.events['base|' + p];
    addLog(s,PNAME[p]+'在'+info(s,id).short+'建立敌后根据地。');
    bumpVer(s);
    return true;
  }
  function rewardGoal(s,p,goal) {
    const kind = s.campaign.rewards?.[p];
    const events = s.foreign.events;
    if (kind === 'hanzhong') s.foreign.forts[goal.id] = p;
    if (kind === 'corridor') for (const id of s.campaign.corridor) s.foreign.forts[id] = p;
    if (kind === 'stores') {
      s.reserveUntil[goal.id] = s.round+3;
      recomputeSupply(s);
    }
    if (kind === 'navy') events['navy|'+p] = true;
    if (kind === 'xian' || kind === 'local') payCampaign(s,p,kind === 'xian' ? 15 : 8);
    if (kind === 'base' && !unlockBase(s,p)) events['base|'+p] = true;
  }
  function reliefCapture(s,p,id,defender) {
    const rule = s.campaign?.relief;
    if (!rule || defender !== rule.enemy || !rule.cities.includes(id)) return;
    const { patron, ally } = rule, events = s.foreign.events;
    if (!isAllied(s,patron,ally) || events['paid|'+id]) return;
    if (p !== ally && !(p === patron && s.round - events.assisted <= 2)) return;
    const amount = Math.min(8,s.players[patron].gold);
    if (!amount) return;
    s.players[patron].gold -= amount;
    payCampaign(s,ally,amount);
    events['paid|'+id] = true;
    shift(s,patron,ally,10);
    addLog(s,'收复'+info(s,id).short+'，唐向回纥支付援军酬金 '+amount+' 金。');
  }
  function settleGoals(s) {
    if (!s.foreign) return;
    for (const p of s.order) {
      if (s.foreign.events['base|'+p]) unlockBase(s,p);
      if (s.foreign.events['due|'+p]) payCampaign(s,p,0);
    }
    for (const [p, goal] of Object.entries(s.campaign.goals || {})) {
      if (s.round !== goal.round || s.goalResults[p] || !s.order.includes(p)) continue;
      const won = s.owner[goal.id] === p && (!goal.second || s.owner[goal.second] === p) && territory(s, p) >= goal.count;
      s.goalResults[p] = won ? '达成' : '未达成';
      const reward = won ? Math.min(8, Math.max(0, 100 - s.epoch[p])) : 0;
      if (won) {
        s.epoch[p] += reward;
        rewardGoal(s,p,goal);
        if (s.politics) {
          s.politics.merit[p].goals++;
          s.politics.merit[p].points += 10;
        }
        s.players[p].prep = Math.min(s.rules.prepareMax ?? 3, (s.players[p].prep || 0) + 1);
      }
      addLog(s, PNAME[p] + '阶段目标' + s.goalResults[p] + (won ? '，世祚 +' + reward + '，整军 +1（受上限限制），' + rewardText(s,p) + '。' : '。'));
    }
  }
  function storySettle(s) {
    if (!s.rules.story) return;
    if (groupVictory(s)) return;
    postwar(s);
    settleGoals(s);
    s.storyFinalDuel = storyIsFinalDuel(s);
    s.storyLateExhaust = storyIsLateExhaust(s);
    if (storyIsA(s)) storySettleA(s); else storySettleOld(s);
    if (s.phase === 'playing') storyFinalDuelAttrition(s);
    if (s.phase === 'playing') storyLateExhaustAttrition(s);
  }
  function storyRanking(s) {
    const survivors = s.order.slice().sort((a, b) =>
      ((s.epoch[b] || 0) - (s.epoch[a] || 0))
      || (total(s, b) - total(s, a))
      || (territory(s, b) - territory(s, a)));
    const out = (s.storyOut || []).slice().reverse();
    return survivors.concat(out);
  }
  function checkVictory(s) {
    if (groupVictory(s)) return;
    if (s.rules.story) {
      if (s.order.length === 1) return finish(s, s.order[0], '最后存活者');
      if (s.rules.storyRoundLimit && s.round >= s.rules.storyRoundLimit) {
        if (s.politics) {
          const [first,second] = campaignStandings(s);
          const tied = second && Math.abs(first.score-second.score) < 1e-9;
          return finish(s,tied ? 'draw' : first.p,s.round + '回合结束，' +
            (tied ? '综合得分并列第一' : '综合得分最高（' + first.score.toFixed(2) + '）'));
        }
        const ranked = storyRanking(s);
        const top = ranked[0], second = ranked[1];
        if (second && (s.epoch[top] || 0) === (s.epoch[second] || 0) && total(s, top) === total(s, second)) {
          return finish(s, 'draw', `${s.rules.storyRoundLimit} 回合结束，世祚与总分相同`);
        }
        return finish(s, top, `${s.rules.storyRoundLimit} 回合结束，世祚最高（${s.epoch[top]}）`);
      }
      return;
    }
    const N = s.g.ids.length;
    for (const p of s.order) {
      if (territory(s, p) >= s.rules.winTerritoryRatio * N) return finish(s, p, `控制了 ${Math.round(s.rules.winTerritoryRatio * 100)}% 以上的可参与地区`);
    }
    if (s.order.length === 1) return finish(s, s.order[0], '其余玩家已失去全部领土');
    const totals = s.order.map((p) => ({ p, v: total(s, p) })).sort((a, b) => b.v - a.v);
    const top = totals[0], second = totals[1];
    const leader = top.v - second.v >= s.rules.leadDiff ? top.p : null;
    if (leader) { s.lead = s.lead.who === leader ? { who: leader, count: s.lead.count + 1 } : { who: leader, count: 1 }; } else s.lead = { who: null, count: 0 };
    if (s.lead.count >= s.rules.leadRounds) return finish(s, leader, `总积分领先 ${s.rules.leadDiff} 分以上并保持 ${s.rules.leadRounds} 个完整回合`);
    if (s.round >= s.rules.rounds) {
      const metrics = [
        (p) => total(s, p), (p) => territory(s, p), (p) => s.players[p].controlled.length, (p) => s.players[p].gold,
      ];
      const names = ['总积分', '领土数量', '控制省份数', '剩余金币'];
      for (let i = 0; i < metrics.length; i++) {
        const vals = s.order.map((p) => ({ p, v: metrics[i](p) })).sort((a, b) => b.v - a.v);
        if (vals[0].v !== vals[1].v) return finish(s, vals[0].p, `${s.rules.rounds} 回合结束，${names[i]}领先（${vals[0].v} : ${vals[1].v}）`);
      }
      return finish(s, 'draw', `${s.rules.rounds} 回合结束，各项指标完全相同`);
    }
  }
  function eliminatePlayer(s, p) {
    s.players[p].out = true;
    if (s.rules.story) {
      s.epoch[p] = 0;
      if (!s.storyOut.includes(p)) s.storyOut.push(p);
    }
    clearDiplomacyFor(s, p);
    s.order = s.order.filter((x) => x !== p);
    enforceAllianceEligibility(s);
    if (!s.order.length) return finish(s, 'draw', '所有玩家都已失去领土');
    s.first = s.order[0]; s.last = s.order[s.order.length - 1]; s.second = s.order[1] || null;
    s.lead = { who: null, count: 0 };
    addLog(s, `${PNAME[p]}失去全部领土，退出对局。`);
    if (s.order.length === 1) finish(s, s.order[0], '其余玩家已失去全部领土');
  }
  /** 将一座城市恢复为中立：清空设施、工事和工业，保留资源属性与首占记录。 */
  function neutralizeCity(s, id) {
    s.owner[id] = null;
    s.level[id] = 0;
    s.fac[id] = { com: 0, tr: 0, dir: null, ind: 0 };
    s.supplied[id] = false;
    delete s.isolatedSince[id];
    delete s.siege[id];
    delete s.mobilized[id];
    delete s.builtRound[id];
    delete s.attackedRound[id];
    delete s.lootedRound[id];
    if (s.storyCore) delete s.storyCore[id];
  }
  /** 连续断供达到上限的城市失去控制，回到中立。设施、工事和工业清空；首都永久豁免。 */
  function resolveIsolationCollapse(s) {
    const limit = s.rules.isolationCollapseRounds || 0;
    if (!limit) return 0;
    const due = [];
    for (const id of s.g.ids) {
      const o = s.owner[id];
      if (!o || s.supplied[id] || s.players[o].capital === id) continue;
      if (isolationRounds(s, id) >= limit) due.push(id);
    }
    if (!due.length) return 0;
    for (const id of due) {
      const o = s.owner[id];
      neutralizeCity(s, id);
      addLog(s, `${PNAME[o]}的 ${info(s, id).short} 连续断供 ${limit} 回合，失去控制，变为中立。`);
    }
    // 中立化可能切断其他城市的补给；新断供从本回合重新计数，不连锁立即中立。
    recomputeSupply(s);
    const zero = s.order.filter((p) => territory(s, p) === 0);
    if (zero.length && zero.length === s.order.length) {
      finish(s, 'draw', '所有玩家都已失去领土');
      return due.length;
    }
    // 同轮断供失地的成员一起出局，避免先移除敌人就把零地队友判成胜者。
    if (s.politics) for (const p of zero) s.epoch[p] = 0;
    for (const p of [...zero]) {
      if (!s.order.includes(p)) continue;
      if (s.rules.story) {
        s.epoch[p] = 0;
        if (!s.storyOut.includes(p)) s.storyOut.push(p);
      }
      if (s.order.length > 2 || s.politics) eliminatePlayer(s, p);
      else finish(s, s.order.find((x) => x !== p) || 'draw', `${PNAME[p]}失去全部领土`);
    }
    for (const p of s.order) s.players[p].controlled = provinceControl(s, p);
    return due.length;
  }
  function requestSurrender(s, p) {
    if (s.phase !== 'playing') return { ok: false, msg: '现在不能发起投降' };
    if (!s.players[p] || s.players[p].out) return { ok: false, msg: '玩家不在对局中' };
    if (s.current !== p) return { ok: false, msg: '只有当前行动方可以发起投降' };
    if (s.surrender) return { ok: false, msg: '已有投降表决进行中' };
    if (s.allianceOffer) return { ok: false, msg: '结盟请求等待回应' };
    if (s.diploOffer) return { ok: false, msg: '外交请求等待回应' };
    if (s.order.length < 2) return { ok: false, msg: '没有其他玩家可确认投降' };
    s.surrender = { by: p, votes: {} };
    addLog(s, `${PNAME[p]}发起投降，等待其他玩家确认。`);
    return { ok: true, pending: true };
  }
  function cancelSurrender(s, p) {
    if (!s.surrender) return { ok: false, msg: '没有进行中的投降表决' };
    if (s.surrender.by !== p) return { ok: false, msg: '只有发起者可以取消投降' };
    delete s.surrender;
    addLog(s, `${PNAME[p]}取消投降表决。`);
    return { ok: true };
  }
  function voteSurrender(s, p, accept) {
    const req = s.surrender;
    if (!req) return { ok: false, msg: '没有进行中的投降表决' };
    if (p === req.by) return { ok: false, msg: '发起者不能投票' };
    if (!s.players[p] || s.players[p].out || !s.order.includes(p)) return { ok: false, msg: '玩家不在对局中' };
    if (Object.prototype.hasOwnProperty.call(req.votes, p)) return { ok: false, msg: '已经投过票' };
    req.votes[p] = !!accept;
    addLog(s, `${PNAME[p]}${accept ? '接受' : '拒绝'}了${PNAME[req.by]}的投降请求。`);
    const others = s.order.filter((x) => x !== req.by);
    if (others.some((x) => !Object.prototype.hasOwnProperty.call(req.votes, x))) return { ok: true, pending: true };
    const yes = others.filter((x) => req.votes[x]).length;
    if (yes * 2 > others.length) return applySurrender(s, req.by);
    delete s.surrender;
    addLog(s, `${PNAME[req.by]}的投降请求未获多数确认，表决结束。`);
    return { ok: true, resolved: true, passed: false };
  }
  function applySurrender(s, by) {
    if (s.politics) s.politics.surrendered[by] = true;
    const old = s.order.slice();
    const wasLast = s.last === by;
    const keepFinalBoard = old.length === 2;
    if (s.rules.story) {
      s.epoch[by] = 0;
      if (!s.storyOut.includes(by)) s.storyOut.push(by);
    }
    clearDiplomacyFor(s, by);
    if (!keepFinalBoard) for (const id of s.g.ids) if (s.owner[id] === by) neutralizeCity(s, id);
    s.players[by].out = true;
    if (!keepFinalBoard) {
      s.players[by].capital = null;
      s.players[by].pendingCapital = false;
      s.players[by].controlled = [];
      s.players[by].zones = [];
    }
    s.order = old.filter((p) => p !== by);
    enforceAllianceEligibility(s);
    delete s.surrender;
    if (!s.order.length) {
      finish(s, 'draw', '所有玩家都已失去领土');
      return { ok: true, resolved: true, passed: true, winner: 'draw' };
    }
    s.first = s.order[0]; s.second = s.order[1] || null; s.last = s.order[s.order.length - 1];
    if (!keepFinalBoard) recomputeSupply(s);
    if (s.order.length === 1) {
      finish(s, s.order[0], `${PNAME[by]}投降`);
      return { ok: true, resolved: true, passed: true, winner: s.order[0] };
    }
    if (s.phase === 'over') return {ok:true,resolved:true,passed:true,winner:s.winner};
    if (wasLast) {
      settle(s);
      if (s.phase === 'playing') {
        s.round++;
        if (s.campaign) recomputeSupply(s);
        s.current = s.first;
        s.lead = { who: null, count: 0 };
        beginPhase(s);
        addLog(s, `第 ${s.round} 回合开始，${PNAME[s.current]}行动。`);
      }
    } else {
      const idx = old.indexOf(by);
      s.current = old[(idx + 1) % old.length];
      s.lead = { who: null, count: 0 };
      beginPhase(s);
    }
    return { ok: true, resolved: true, passed: true };
  }
  function allianceRequestInfo(s, p, to) {
    if (alliancePlayerCount(s) < 3) return { error: '只有三人及以上对局可以结盟' };
    if (s.surrender || s.allianceOffer || s.diploOffer) return { error: '已有表决或外交请求进行中' };
    if (to === p || !to || !s.players[to] || !s.order.includes(to)) return { error: '请选择其他势力' };
    if (vassalOf(s, p) || vassalOf(s, to)) return { error: '附庸不能加入联盟' };
    const bp = findBloc(s, p), bt = findBloc(s, to);
    if (s.foreign) {
      const left = bp?.members || [p], right = bt?.members || [to];
      for (const a of left) for (const b of right) {
        if (activePact(s,a,b,'peace')?.postwar) return {error:'战后停战期结束后才能重新结盟'};
        if (blockedPartner(s,a,b)) return { error: PNAME[a] + '与' + PNAME[b] + '敌意过深，需先缓和关系' };
      }
    }
    if (bp && bt && bp === bt) return { error: '双方已经在同一个联盟' };
    if (bp && bt) return { error: '暂不支持两个联盟直接合并' };
    if (bp) {
      if (bp.leader !== p) return { error: '只有盟主可以邀请入盟' };
      if (bp.members.length >= blocCap(s)) return { error: '联盟人数已达上限' };
      const c = s.rules.allianceInviteCost || { ap: 1, gold: 0 };
      return { role: 'invite', cost: c, blocId: bp.id };
    }
    if (bt) {
      if (bt.leader !== to) return { error: '只能向盟主申请加入' };
      if (bt.members.length >= blocCap(s)) return { error: '联盟人数已达上限' };
      return { role: 'join', cost: allianceJoinCost(s), blocId: bt.id };
    }
    const c = allianceCost(s);
    const target = s.players[to];
    const j = allianceJoinCost(s);
    if (!target || target.gold < j.gold) return { error: '对方金币不足，无法支付入盟费用' };
    return { role: 'found', cost: c, blocId: null };
  }
  function requestAlliance(s, p, to) {
    if (s.phase !== 'playing' || s.current !== p) return { ok: false, msg: '现在不能发起结盟' };
    const info = allianceRequestInfo(s, p, to);
    if (info.error) return { ok: false, msg: info.error };
    const c = info.cost; const pl = s.players[p];
    if (pl.ap < c.ap) return { ok: false, msg: `行动力不足（需要 ${c.ap} AP）` };
    if (pl.gold < c.gold) return { ok: false, msg: `金币不足（需要 ${c.gold} 金币）` };
    pl.ap -= c.ap; pl.gold -= c.gold; pl.allianceRound = s.round;
    s.allianceOffer = { by: p, to, role: info.role, blocId: info.blocId };
    bumpVer(s);
    const label = info.role === 'join' ? '申请加入联盟' : info.role === 'invite' ? '邀请入盟' : '发起结盟';
    addLog(s, `${PNAME[p]}花费 ${c.ap} AP + ${c.gold} 金币，向${PNAME[to]}${label}。`);
    return { ok: true, type: 'alliance', to, offer: true, ap: c.ap, gold: c.gold, role: info.role };
  }
  function respondAlliance(s, p, accept) {
    if (s.phase !== 'playing') return { ok: false, msg: '对局未在进行' };
    const offer = s.allianceOffer;
    if (!offer) return { ok: false, msg: '没有进行中的结盟请求' };
    if (offer.to !== p) return { ok: false, msg: '不是给你的结盟请求' };
    if (!s.players[p] || s.players[p].out || !s.order.includes(p)) return { ok: true, accepted: false, resolved: true };
    const role = offer.role || 'found';
    if (!accept) {
      s.allianceOffer = null;
      addLog(s, `${PNAME[p]}拒绝了${PNAME[offer.by]}的入盟请求。`);
      return { ok: true, accepted: false, resolved: true };
    }
    const join = allianceJoinCost(s);
    const targetPl = s.players[p];
    if (role === 'found' || role === 'invite') {
      if (targetPl.gold < join.gold) {
        s.allianceOffer = null;
        addLog(s, `${PNAME[p]}金币不足，无法加入${PNAME[offer.by]}的联盟。`);
        return { ok: true, accepted: false, resolved: true };
      }
    }
    if (role === 'found') {
      const bp = findBloc(s, offer.by), bt = findBloc(s, p);
      if (bp || bt || !s.order.includes(offer.by)) {
        s.allianceOffer = null;
        addLog(s, `${PNAME[p]}无法接受${PNAME[offer.by]}的结盟请求。`);
        return { ok: true, accepted: false, resolved: true };
      }
      targetPl.gold -= join.gold;
      const b = { id: 'b' + (++s.blocSeq), leader: offer.by, members: [offer.by, p], foundedRound: s.round, lastCallRound: null, call: null };
      ensureBlocs(s).push(b);
      shift(s,p,offer.by,25);
      s.allianceOffer = null;
      targetPl.allianceRound = s.round;
      addLog(s, `${PNAME[p]}支付 ${join.gold} 金币，与${PNAME[offer.by]}结成联盟。`);
      enforceAllianceEligibility(s);
      recomputeSupply(s);
      return { ok: true, accepted: true, resolved: true };
    }
    const b = role === 'invite' ? findBlocById(s, offer.blocId) : findBlocById(s, offer.blocId);
    const valid = b && (role === 'invite'
      ? b.leader === offer.by && !findBloc(s, p) && b.members.length < blocCap(s)
      : b.leader === p && !findBloc(s, offer.by) && b.members.length < blocCap(s));
    if (!valid) {
      s.allianceOffer = null;
      addLog(s, `${PNAME[p]}无法接受${PNAME[offer.by]}的入盟请求。`);
      return { ok: true, accepted: false, resolved: true };
    }
    if (role === 'invite') {
      targetPl.gold -= join.gold;
      targetPl.allianceRound = s.round;
      b.members.push(p);
      addLog(s, `${PNAME[p]}支付 ${join.gold} 金币，加入${PNAME[offer.by]}的联盟。`);
    } else {
      b.members.push(offer.by);
      addLog(s, `${PNAME[p]}接受${PNAME[offer.by]}加入联盟。`);
    }
    const newcomer = role === 'invite' ? p : offer.by;
    for (const m of b.members) if (m !== newcomer) shift(s,m,newcomer,25);
    s.allianceOffer = null;
    enforceAllianceEligibility(s);
    recomputeSupply(s);
    return { ok: true, accepted: true, resolved: true };
  }
  function cancelAlliance(s, p) {
    if (!s.allianceOffer || s.allianceOffer.by !== p) return { ok: false, msg: '没有可取消的结盟请求' };
    s.allianceOffer = null;
    addLog(s, `${PNAME[p]}取消入盟请求。`);
    return { ok: true };
  }
  function breakAlliance(s, p, attacking = false) {
    const b = findBloc(s, p);
    if (!b) return { ok: false, msg: '当前没有盟友' };
    if (b.members.some(o => sameGroup(s,p,o))) return {ok:false,msg:'不能退出共同胜利集团'};
    if (b.locked && hasBlocExternal(s, b) && (attacking || !mayRealign(s,p,b))) return { ok: false, msg: '盟外仍有敌对势力，联盟锁定暂不能退出' };
    if (s.current !== p) return { ok: false, msg: '只能在自己的行动阶段退出联盟' };
    const c = betrayalCost(s);
    if (s.players[p].gold < c) return { ok: false, msg: `退出联盟需要 ${c} 金币` };
    const others = b.members.filter((x) => x !== p);
    for (const other of others) {
      shift(s,other,p,attacking ? -65 : -30,-15);
    }
    s.players[p].gold -= c;
    clearAllianceFor(s, p);
    const target = s.campaign?.switchSide?.[p];
    if (target && s.order.includes(target) && !b.members.includes(target) && !s.foreign.events['switch|'+p]) {
      s.foreign.events['switch|'+p] = true;
      for (const o of findBloc(s,target)?.members || [target]) shift(s,p,o,35);
      addLog(s, '绥远脱离原阵营，可向东路野战军申请入盟。');
    } else {
      s.players[p].allianceRound = s.round;
    }
    recomputeSupply(s);
    addLog(s, `${PNAME[p]}支付 ${c} 金币退出联盟（原成员：${others.map((x) => PNAME[x]).join('、')}）。`);
    return { ok: true, type: 'breakAlliance', gold: c, ally: others[0] || null };
  }
  function issueBlocCall(s, p, a) {
    const b = commandGroup(s, p);
    const c = costOf(s, p, a);
    const pl = s.players[p];
    pl.ap -= c.ap; pl.gold -= c.gold;
    b.lastCallRound = s.round;
    b.call = { target: a.id, mode: a.mode, fromRound: s.round, throughRound: s.round + 1 };
    if (s.foreign && !findBloc(s,p)) s.foreign.orders[p] = {lastCallRound:s.round, call:b.call};
    bumpVer(s);
    const modeName = a.mode === 'attack' ? '强攻（成员进攻该城 +1 攻击）' : '协饷（成员进攻该城 −2 金）';
    addLog(s, `${PNAME[p]}发出召集令：目标 ${info(s, a.id).short}，${modeName}，即刻生效，持续至第 ${b.call.throughRound} 回合结束。`);
    return { ok: true, type: 'blocCall', id: a.id, mode: a.mode, ap: c.ap, gold: c.gold };
  }
  function transferBlocLeader(s, p, to) {
    const b = findBloc(s, p);
    if (!b) return { ok: false, msg: '需要先加入一个联盟' };
    if (b.leader !== p) return { ok: false, msg: '只有盟主可以让位' };
    if (!to || to === p || !b.members.includes(to)) return { ok: false, msg: '只能让位给同一联盟成员' };
    b.leader = to;
    b.call = null;
    bumpVer(s);
    addLog(s, `${PNAME[p]}把盟主让给${PNAME[to]}。`);
    return { ok: true, type: 'blocLeader', to };
  }
  function diploRequestInfo(s, p, kind, to, city, res) {
    if (alliancePlayerCount(s) < 3) return { error: '只有三人及以上对局可以使用外交' };
    if (s.surrender || s.allianceOffer || s.diploOffer) return { error: '已有表决或外交请求进行中' };
    if (!to || to === p || !s.players[to] || !s.order.includes(to)) return { error: '请选择其他势力' };
    const pVassal = vassalOf(s, p), tVassal = vassalOf(s, to);
    if (kind !== 'peace' && blockedPartner(s,p,to)) return { error: '双方敌意过深，需先缓和关系' };
    if (kind === 'vassal') {
      if (pVassal) return { error: '已经是附庸，不能再次称臣' };
      if (tVassal) return { error: '不能向附庸称臣' };
      if (findBloc(s, p)) return { error: '联盟成员不能同时称臣' };
      if (vassalsOf(s, p).length) return { error: '已有附庸的宗主不能再向他人称臣' };
      if (vassalsOf(s, to).length >= vassalCap(s)) return { error: '对方附庸数量已达上限' };
      if (activePact(s, p, to)) return { error: '已有停战或和亲关系，不能称臣' };
      return { cost: { ap: 1, gold: 0 } };
    }
    if (kind === 'peace') {
      if (pVassal || tVassal) return { error: '附庸不能割地求和' };
      if (areLockedRivals(s, p, to)) return { error: '对立锁定阵营之间不能割地求和' };
      const id = city;
      if (!id || s.owner[id] !== p) return { error: '只能割让自己的城市' };
      if (s.players[p].capital === id) return { error: '首都不能割让' };
      if (!s.g.land[id].some((n) => s.owner[n] === to)) return { error: '只能割让与对方接壤的边境城市' };
      if (activePact(s, p, to)) return { error: '双方已有停战或和亲' };
      if (isAllied(s, p, to)) return { error: '联盟成员之间不需要割地求和' };
      const key = pactKey(p, to);
      if (s.peaceCooldown && s.peaceCooldown[key] > s.round) return { error: '停战冷却中' };
      return { cost: { ap: 1, gold: 0 } };
    }
    if (kind === 'marriage') {
      if (s.storyMeta && s.storyMeta.noMarriage) return { error: '该剧本未启用和亲外交' };
      if (pVassal || tVassal) return { error: '附庸不能和亲' };
      if (areLockedRivals(s, p, to)) return { error: '对立锁定阵营之间不能和亲' };
      const shared = res || 'energy';
      if (!['energy', 'steel', 'grain', 'rare'].includes(shared)) return { error: '请选择要共享的战略资源' };
      if (isAllied(s, p, to)) return { error: '联盟成员之间不需要和亲' };
      if (activePact(s, p, to)) return { error: '双方已有停战或和亲' };
      if ((s.pacts || []).some((x) => x.type === 'marriage' && x.until >= s.round && (x.a === p || x.b === p))) return { error: '本方已有和亲' };
      if ((s.pacts || []).some((x) => x.type === 'marriage' && x.until >= s.round && (x.a === to || x.b === to))) return { error: '对方已有和亲' };
      if (s.marriageUsed && s.marriageUsed[pactKey(p, to)]) return { error: '双方已经和亲过' };
      return { cost: { ap: 1, gold: s.rules.marriageCost ?? 10 } };
    }
    return { error: '未知外交请求' };
  }
  function requestDiplo(s, p, kind, to, city, res) {
    if (s.phase !== 'playing' || s.current !== p) return { ok: false, msg: '现在不能发起外交请求' };
    const info = diploRequestInfo(s, p, kind, to, city, res);
    if (info.error) return { ok: false, msg: info.error };
    const pl = s.players[p];
    if (pl.ap < info.cost.ap) return { ok: false, msg: `行动力不足（需要 ${info.cost.ap} AP）` };
    if (pl.gold < info.cost.gold) return { ok: false, msg: `金币不足（需要 ${info.cost.gold} 金币）` };
    pl.ap -= info.cost.ap; pl.gold -= info.cost.gold; pl.diploRound = s.round;
    s.diploOffer = { kind, by: p, to, city: city || null, res: kind === 'marriage' ? (res || 'energy') : null };
    bumpVer(s);
    const label = kind === 'vassal' ? '向对方称臣' : kind === 'peace' ? '割地求和' : '请求和亲';
    addLog(s, `${PNAME[p]}${label}，向${PNAME[to]}发出请求。`);
    return { ok: true, type: kind, to, offer: true, ap: info.cost.ap, gold: info.cost.gold };
  }
  function respondDiplo(s, p, accept) {
    if (s.phase !== 'playing') return { ok: false, msg: '对局未在进行' };
    const offer = s.diploOffer;
    if (!offer) return { ok: false, msg: '没有进行中的外交请求' };
    if (offer.to !== p) return { ok: false, msg: '不是给你的外交请求' };
    if (!s.players[p] || s.players[p].out || !s.order.includes(p)) return { ok: true, accepted: false, resolved: true };
    if (!accept) {
      s.diploOffer = null;
      addLog(s, `${PNAME[p]}拒绝了${PNAME[offer.by]}的外交请求。`);
      return { ok: true, accepted: false, resolved: true };
    }
    const by = offer.by;
    s.diploOffer = null;
    if (offer.kind === 'vassal') {
      const validation = diploRequestInfo(s, by, 'vassal', p, null);
      if (validation.error) { s.diploOffer = null; return { ok: true, accepted: false, resolved: true }; }
      s.vassalOf = s.vassalOf || {};
      s.vassalOf[by] = p;
      if (s.foreign) s.foreign.status[by] = '直属';
      shift(s,by,p,15);
      s.diploOffer = null;
      addLog(s, `${PNAME[by]}向${PNAME[p]}称臣，成为附庸。`);
      bumpVer(s);
      if (!groupVictory(s)) enforceVassalEligibility(s);
      return { ok: true, accepted: true, resolved: true };
    }
    if (offer.kind === 'peace') {
      const validation = diploRequestInfo(s, by, 'peace', p, offer.city);
      if (validation.error || s.owner[offer.city] !== by) { s.diploOffer = null; return { ok: true, accepted: false, resolved: true }; }
      s.owner[offer.city] = p;
      shift(s,by,p,10,15);
      s.players[p].controlled = provinceControl(s, p);
      s.players[by].controlled = provinceControl(s, by);
      s.pacts = s.pacts || [];
      s.pacts.push({ type: 'peace', a: by, b: p, until: s.round + (s.rules.peaceTruceRounds ?? 5) });
      s.peaceCooldown = s.peaceCooldown || {};
      s.peaceCooldown[pactKey(by, p)] = s.round + (s.rules.peaceCooldownRounds ?? 5);
      s.diploOffer = null;
      recomputeSupply(s);
      bumpVer(s);
      addLog(s, `${PNAME[by]}割让${info(s, offer.city).short}给${PNAME[p]}，在 ${s.rules.peaceTruceRounds ?? 5} 回合内停战。`);
      return { ok: true, accepted: true, resolved: true };
    }
    if (offer.kind === 'marriage') {
      const validation = diploRequestInfo(s, by, 'marriage', p, null, offer.res || 'energy');
      if (validation.error) { return { ok: true, accepted: false, resolved: true }; }
      s.pacts = s.pacts || [];
      s.pacts.push({ type: 'marriage', a: by, b: p, until: s.round + (s.rules.marriageRounds ?? 8), res: offer.res || 'energy' });
      s.marriageUsed = s.marriageUsed || {};
      s.marriageUsed[pactKey(by, p)] = true;
      shift(s,by,p,25);
      s.diploOffer = null;
      recomputeSupply(s);
      bumpVer(s);
      addLog(s, `${PNAME[by]}与${PNAME[p]}和亲：${s.rules.marriageRounds ?? 8} 回合互不侵犯，双方每回合 +${s.rules.marriageIncome ?? 2} 金，共享${RES_NAME[offer.res] || '战略资源'}资源。`);
      return { ok: true, accepted: true, resolved: true };
    }
    s.diploOffer = null;
    return { ok: true, accepted: false, resolved: true };
  }
  function cancelDiplo(s, p) {
    if (!s.diploOffer || s.diploOffer.by !== p) return { ok: false, msg: '没有可取消的外交请求' };
    s.diploOffer = null;
    addLog(s, `${PNAME[p]}取消外交请求。`);
    return { ok: true };
  }
  function breakVassal(s, p) {
    const suz = vassalOf(s, p);
    if (!suz) return { ok: false, msg: '当前不是附庸' };
    const cost = s.rules.vassalIndependenceCost ?? 10;
    if (s.players[p].gold < cost) return { ok: false, msg: `独立需要 ${cost} 金币` };
    if (!canSecede(s,p)) return {ok:false,msg:independenceHint(s,p)};
    s.players[p].gold -= cost;
    delete s.vassalOf[p];
    shift(s,suz,p,-30,-10);
    bumpVer(s);
    addLog(s, `${PNAME[p]}支付 ${cost} 金币，脱离${PNAME[suz]}独立。`);
    return { ok: true, type: 'breakVassal', gold: cost, suzerain: suz };
  }
  function breakMarriage(s, p) {
    const pact = activeMarriageOf(s, p);
    if (!pact) return { ok: false, msg: '当前没有和亲' };
    const other = pact.a === p ? pact.b : pact.a;
    shift(s,other,p,-45,-20);
    s.pacts = (s.pacts || []).filter((x) => x !== pact);
    recomputeSupply(s);
    if (s.rules.story) {
      s.epoch[p] = Math.max(0, (s.epoch[p] ?? 100) - (s.rules.marriageBreakEpoch ?? 5));
      addLog(s, `${PNAME[p]}背弃与${PNAME[other]}的和亲，世祚 −${s.rules.marriageBreakEpoch ?? 5} → ${s.epoch[p]}。`);
      bumpVer(s);
      if (s.epoch[p] <= 0) storyEliminate(s, p, '背弃和亲');
      return { ok: true, type: 'breakMarriage', epoch: s.rules.marriageBreakEpoch ?? 5, other };
    }
    const cost = s.rules.marriageBreakGold ?? 10;
    s.players[p].gold = Math.max(0, s.players[p].gold - cost);
    addLog(s, `${PNAME[p]}支付 ${cost} 金，背弃与${PNAME[other]}的和亲。`);
    bumpVer(s);
    return { ok: true, type: 'breakMarriage', gold: cost, other };
  }
  function finish(s, winner, reason) {
    if (s.phase === 'over') return;
    s.phase = 'over'; s.winner = winner; s.reason = reason;
    if (s.politics && winner !== 'draw') {
      const g = victoryGroup(s,winner);
      s.winningGroup = g?.name;
      s.winners = (g?.members || [winner]).filter(p => s.order.includes(p));
      s.recognized = (g?.members || []).filter(p => {
        const m = s.politics.merit[p];
        return !s.order.includes(p) && !s.politics.surrendered[p] && m.points + m.losses > 0;
      });
      if (g) return addLog(s,g.name + '共同获胜。' + reason + '。');
    }
    addLog(s, winner === 'draw' ? `平局：${reason}。` : `${PNAME[winner]}获胜：${reason}。`);
  }

  // ------------------------------------------------------------------ 枚举（AI / UI 提示用）
  function legalTargets(s, p, type) {
    const out = [];
    for (const id of s.g.ids) if (!check(s, p, { type, id })) out.push(id);
    return out;
  }
  function isFrontier(s, id) {
    const o = s.owner[id];
    return s.g.nb[id].some((n) => s.owner[n] && s.owner[n] !== o);
  }

  return {
    OPP, PNAME, TERRAIN_NAME, DIR_NAME, TRAIT_NAME, RES_NAME, RES_ICON, THEATER_POSTURE, BASE_RULES, FRENZY_RULES, PRESETS, makeRules, buildGraph, newGame, newStoryGame, resolveStoryScenario, clone, distance,
    theaterCap, playerTheaters, theaterByHq, isCityParalyzed, theaterAssignments, theaterOfCity, theaterAttackContext, theaterExpandMobile, theaterCanBuildAt, theaterIncomeDelta,
    costOf, canRally, canPrepare, industryBonus, industryCap, effI, railNetworkCenter, railIndustryBonus, marketAccess, isMarketNode, isMarketHubNode, industryLootReady, resourceInfo, resourceEffects, rareRevealAt, rarePierceFor, marketLinkInfo, railSupport, railAttackSave, isRailStation, railKey, railNeighbors, hasRailEdge, customRailCount, buildRailTargets, railDamaged, railDownAt, railRepairableAt, damageRailAt, repairRailAt, supAbility, cityOutput, naturalDef, effE, effD, capacityUsed, logisticsOf, cityIncome, zoneProgress, zoneMembers, hasTrait, cityTSupport,
    pickCapital, capitalCheck, chooseCapital, check, perform, endPhase, endPhaseGain, recomputeSupply, isPersistentIsolation, isolationRounds, supplyInfo, railExpandSource, railExpandSave, settle,
    requestSurrender, cancelSurrender, voteSurrender,
    isAllied, requestAlliance, respondAlliance, cancelAlliance, breakAlliance, issueBlocCall, transferBlocLeader, findBloc, blocCap, blocCallCost, activeBlocCall, allianceRequestInfo, allianceJoinCost, ensureBlocs, hasBlocExternal, areLockedRivals,
    vassalOf, vassalCap, activePact, sharesLandBorder, diploRequestInfo, requestDiplo, respondDiplo, cancelDiplo, breakVassal, breakMarriage, enforceAllianceEligibility,
    commandGroup, rewardText, opinion, mutual, attitude, bond, taxRate, independenceHint, blockedPartner, march, passage, joint, sameSiegeCamp, campaignRate, resistanceAt, storyDistance, storyKeyValue, victoryGroup, campaignStandings, storyFlipFactor, storyApBonus, storyRanking, storySettle, storyDominanceLoss, isStoryScorched, isStoryDynamicCoreOf,
    territory, total, scoreParts, ownedIds, provinceControl, provinceProgress, knownLevel, preview, attackPower, defensePower,
    supportCount, legalTargets, isFrontier, hasSuppliedNeighbor, hasAttackSource, info,
  };
});





