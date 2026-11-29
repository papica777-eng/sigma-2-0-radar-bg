// =============================================================================
// NAsvetlo — ПИРАМИДАТА: Interactive Corporate Matryoshka & UBO Tracing Engine
// Client-side high-DPI canvas hierarchical directed graph:
//   - Multi-tier ownership chains (UBO -> HoldCo -> Operating Co -> State Concession)
//   - Animated flow pulses along control edges
//   - Hover inspection tooltips & node selection drawer sync
//   - 5 Investigated Case Presets with 1-click switching
//   - "Open in master МРЕЖАТА" BFS deep-link bridging
// =============================================================================
(function () {
  'use strict';

  var canvas = document.getElementById('piramidaCanvas');
  if (!canvas) return;

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var container = document.getElementById('piramidaCanvasWrapper');
  var hudTitle = document.getElementById('piramidaHudTitle');
  var masterTraceBtn = document.getElementById('piramidaTraceInMasterBtn');

  // Detail drawer elements
  var drawer = document.getElementById('piramidaNodeDetail');
  var dBadge = document.getElementById('piramidaDetailBadge');
  var dName = document.getElementById('piramidaDetailName');
  var dEik = document.getElementById('piramidaDetailEik');
  var dControl = document.getElementById('piramidaDetailControl');
  var dAddress = document.getElementById('piramidaDetailAddress');
  var dRep = document.getElementById('piramidaDetailRep');
  var dVolumeLbl = document.getElementById('piramidaDetailVolumeLbl');
  var dVolume = document.getElementById('piramidaDetailVolume');
  var closeDetailBtn = document.getElementById('piramidaCloseDetail');

  // Multi-tier Case Study Datasets (Live TRRULNC & ME Registries)
  var PYRAMID_CASES = {
    sliven: {
      name: 'Пътно поддържане-Сливен (5 нива: 4 фирмени етажа + 1 ФЛ)',
      concessionFrom: 'eik:176789460',
      uboTo: 'ubo:ВЕСЕЛИН_РАЙЧЕВ_ГЕОРГИЕВ',
      nodes: [
        {
          id: 'ubo:veselin',
          label: 'ВЕСЕЛИН РАЙЧЕВ ГЕОРГИЕВ',
          tier: 'apex',
          tierLabel: 'НИВО 5 (ВРЪХ) · ФЛ / 70,4% ЕФЕКТИВЕН ДЯЛ',
          badge: 'НИВО 5 · UBO (70,4% ЕФ. ДЯЛ)',
          eik: 'ФЛ (зад 4 фирмени етажа)',
          control: 'Ефективен дял в основата: 70,4% (88% × 100% × 80% × 100%). Държи 88,0% (€13 464 от €15 300) в „Риал Тех“ ООД; останалите 12,0% (€1 836) са на „Маскар“ ЕООД (ЕИК 201462392, 100% собств. Емил Райчев Георгиев → 9,6% еф. дял) + 20,0% Нина Д. Георгиева в Етаж 2 = 100,0%',
          address: 'гр. София, ул. „Владайска“ № 43, ОФИС СГРАДА, ет. 1',
          rep: 'Действителен собственик по чл. 63 ЗМИП (мажоритарен краен контрол)',
          volume: '€154,86 млн. консолидиран обем на групата (чрез Етаж 1) + 35-г. концесия „Бинкос“',
          shortVolume: '70,4% еф. дял · €154,86M (група)',
          level: 0,
        },
        {
          id: 'hold:rial',
          label: 'РИАЛ ТЕХ ООД',
          tier: 'holding',
          tierLabel: 'НИВО 4 (ЕТАЖ 4) · ХОЛДИНГ-МАЙКА',
          badge: 'ЕТАЖ 4 · ТРРЮЛНЦ',
          eik: '200080596',
          control: '100% едноличен собственик на СК „Път Строй Инвест“ ЕООД (CR_F_23_L). Собственост в самото „Риал Тех“ ООД (капитал €15 300): Веселин Р. Георгиев (88% / €13 464) и „Маскар“ ЕООД, ЕИК 201462392 (12% / €1 836, собств. Емил Р. Георгиев)',
          address: 'гр. София, р-н Красно село, ул. „Владайска“ № 43, ет. 1 (Общ адрес с Етаж 1 и 2)',
          rep: 'Златина Минчева Димова (Управител)',
          volume: '€154,86 млн. консолидиран обем на групата (чрез дъщерни дружества; без директни ЗОП на Риал Тех ООД)',
          shortVolume: 'Консолидиран (чрез дъщерни)',
          level: 1,
        },
        {
          id: 'hold:sk_pat',
          label: 'СК „ПЪТ СТРОЙ ИНВЕСТ“ ЕООД',
          tier: 'holding',
          tierLabel: 'НИВО 3 (ЕТАЖ 3) · МЕЖДИННО ДРУЖЕСТВО',
          badge: 'ЕТАЖ 3 · ТРРЮЛНЦ',
          eik: '128053084',
          control: '80% (точно 79,98%) дял в Етаж 2 „Инмат Козарево“ ООД: €10 470 от общ капитал €13 090 (превалутиран в ТРРЮЛНЦ от 25 600 лв. по Закона за еврото 2026; CR_F_19_L)',
          address: 'гр. Ямбол, бул. „Европа“ № 24',
          rep: 'Донка Танева Ганчева (Управител)',
          volume: '€154,86 млн. консолидиран обем на групата (чрез дъщерни дружества)',
          shortVolume: '80% в Етаж 2 · €10 470 / €13 090',
          level: 2,
        },
        {
          id: 'hold:inmat',
          label: 'ИНМАТ КОЗАРЕВО ООД',
          tier: 'holding',
          tierLabel: 'НИВО 2 (ЕТАЖ 2) · ДЪЩЕРНА ФИРМА',
          badge: 'ЕТАЖ 2 · ТРРЮЛНЦ',
          eik: '838168533',
          control: '100% едноличен собственик на Етаж 1 (Пътно поддържане-Сливен ЕООД, CR_F_23_L). Съдружници в самото „Инмат Козарево“ ООД (капитал €13 090): СК „Път Строй Инвест“ ЕООД (80% / €10 470) и миноритарен съдружник Нина Димова Георгиева (20% / €2 620)',
          address: 'гр. София, р-н Красно село, ул. „Владайска“ № 43, ет. 1 (Общ адрес с Етаж 1 и 4)',
          rep: 'Николай Стоянов Енчев (Управител)',
          volume: '€154,86 млн. консолидиран обем на групата (чрез дъщерното Етаж 1)',
          shortVolume: '100% в Етаж 1 · 20% Нина Георгиева тук',
          level: 3,
        },
        {
          id: 'base:sliven',
          label: 'ПЪТНО ПОДДЪРЖАНЕ-СЛИВЕН ЕООД',
          tier: 'base',
          tierLabel: 'НИВО 1 (ЕТАЖ 1) · ДИРЕКТЕН ЗОП ИЗПЪЛНИТЕЛ',
          badge: 'ЕТАЖ 1 · ОСНОВА',
          eik: '119524605',
          control: 'Едноличен пряк титуляр по ЗОП договори и 35-годишен концесионен договор (100% собственост на Етаж 2 „Инмат Козарево“ ООД)',
          address: 'гр. София, ул. „Владайска“ № 43, ет. 1 (Идентичен адрес с Етаж 2 и Етаж 4!)',
          rep: 'Господин Добрев Господинов (Управител)',
          volume: '€154,86 млн. директни ЗОП/ДЗЗД държавни поръчки',
          shortVolume: '€154,86 млн. директни ЗОП',
          level: 4,
        },
        {
          id: 'conc:binkos',
          label: 'КАРИЕРА „БИНКОС“ (35 ГОДИНИ)',
          tier: 'concession',
          tierLabel: 'АКТИВ КЪМ ЕТАЖ 1 · ДЪРЖАВНА КОНЦЕСИЯ (МЕ)',
          badge: 'МЕ КОНЦЕСИЯ (АКТИВ)',
          eik: 'Акт № 26 / 15.04.2008 г.',
          control: 'Държавен концесионен актив към Етаж 1 (не е отделен фирмен етаж): ексклузивен добив на строителни материали (андезити) за АМ „Тракия“',
          address: 'с. Бинкос, община Сливен',
          rep: 'Министерство на енергетиката (Концедент)',
          volume: '35 години концесионен срок (публично-частно партньорство)',
          shortVolume: '35 г. концесия МЕ',
          level: 5,
        },
      ],
      edges: [
        { source: 'ubo:veselin', target: 'hold:rial', share: '88% (70,4% еф. дял) · +12% Маскар', note: 'Чл. 63 ЗМИП + CR_F_19_L' },
        { source: 'hold:rial', target: 'hold:sk_pat', share: '100% капитал', note: 'CR_F_23_L Едноличен собственик' },
        { source: 'hold:sk_pat', target: 'hold:inmat', share: '80% (€10 470 / €13 090) · +20% Н. Георгиева', note: 'CR_F_19_L Мажоритарен съдружник' },
        { source: 'hold:inmat', target: 'base:sliven', share: '100% капитал на Етаж 1', note: 'CR_F_23_L Собственик на капитала' },
        { source: 'base:sliven', target: 'conc:binkos', share: 'Концесионен актив (МЕ)', note: '35 г. договор с МЕ' },
      ],
    },
    trace: {
      name: 'Трейс Груп Холд (Борсов холдинг → Трейс БГ)',
      concessionFrom: 'eik:176789460',
      uboTo: 'ubo:НИКОЛАЙ_ГАНЧЕВ_МИХАЙЛОВ',
      nodes: [
        {
          id: 'ubo:mihaylov',
          label: 'НИКОЛАЙ ГАНЧЕВ МИХАЙЛОВ',
          tier: 'apex',
          tierLabel: 'ВРЪХ · КРАЕН БЕНЕФИЦИЕНТ',
          badge: 'UBO (§ 2 ЗМИП)',
          eik: 'ФЛ (Краен контрол)',
          control: 'Мажоритарен акционер и Председател на НС на Трейс Груп Холд АД',
          address: 'гр. София, бул. „Никола Вапцаров“ № 140',
          rep: 'Действителен собственик по ЗМИП',
          volume: '€139,37 млн. ЗОП/ДЗЗД инфраструктурни договори',
          level: 0,
        },
        {
          id: 'hold:trace_group',
          label: 'ТРЕЙС ГРУП ХОЛД АД',
          tier: 'holding',
          tierLabel: 'ХОЛДИНГ-МАЙКА · БФБ',
          badge: 'ХОЛДИНГ · ЕИК 123682269',
          eik: '123682269',
          control: '100% собственик на капитала на Трейс БГ ЕООД',
          address: 'гр. София, р-н Лозенец, бул. „Никола Вапцаров“ № 140',
          rep: 'Боян Стоянов Делчев (Главен изпълнителен директор)',
          volume: 'Българска фондова борса (TRH)',
          level: 1,
        },
        {
          id: 'base:trace_bg',
          label: 'ТРЕЙС БГ ЕООД',
          tier: 'base',
          tierLabel: 'ОСНОВА · ОПЕРАТИВЕН ЛИДЕР',
          badge: 'ОПЕРАТИВНО ЕООД',
          eik: '207021725',
          control: 'Основен строителен оператор за пътна поддръжка и магистрали',
          address: 'гр. София / гр. Стара Загора',
          rep: 'Кирил Райков Райков (Управител)',
          volume: '€139,4 млн. активни обществени поръчки',
          level: 2,
        },
        {
          id: 'conc:vinarovo',
          label: 'КАРИЕРА „ВИНАРОВО“ (35 ГОДИНИ)',
          tier: 'concession',
          tierLabel: 'ДЪРЖАВЕН РЕСУРС · МЕ',
          badge: 'МЕ КОНЦЕСИЯ',
          eik: 'Концесионен договор 2012 г.',
          control: 'Добив на трошен камък и инертни материали за южни пътни лотове',
          address: 'с. Винарово, община Чирпан',
          rep: 'Министерство на енергетиката',
          volume: '35 години ексклузивен добив',
          level: 3,
        },
      ],
      edges: [
        { source: 'ubo:mihaylov', target: 'hold:trace_group', share: 'Краен контрол', note: 'ЗМИП чл. 63' },
        { source: 'hold:trace_group', target: 'base:trace_bg', share: '100% дял', note: 'CR_F_23_L Едноличен собственик' },
        { source: 'base:trace_bg', target: 'conc:vinarovo', share: '35-г. концесия', note: 'Регистър МЕ' },
      ],
    },
    kardzhali: {
      name: 'ПСП Строй → Пътстройинженеринг (99.615% холдинг)',
      concessionFrom: 'eik:176789460',
      uboTo: 'ubo:ПЕТЪР_СТЕФАНОВ_ПЕШЕВ',
      nodes: [
        {
          id: 'ubo:peshev',
          label: 'ПЕТЪР СТЕФАНОВ ПЕШЕВ',
          tier: 'apex',
          tierLabel: 'ВРЪХ · КРАЕН СОБСТВЕНИК',
          badge: 'UBO (60% ХОЛДИНГ)',
          eik: 'ФЛ (Краен собственик)',
          control: '60% дял в ПСП Строй АД → 99.615% контрол над Пътстройинженеринг АД',
          address: 'гр. София, бул. „Джеймс Баучер“ № 95-97',
          rep: 'Действителен собственик чл. 63 ЗМИП',
          volume: '€80,57 млн. ЗОП/ДЗЗД обем в Родопския регион',
          level: 0,
        },
        {
          id: 'hold:psp',
          label: 'ПСП СТРОЙ АД',
          tier: 'holding',
          tierLabel: 'ХОЛДИНГ-МАЙКА',
          badge: 'ХОЛДИНГ · ЕИК 204070457',
          eik: '204070457',
          control: 'Притежава 99,615% от капитала на регионалния строител',
          address: 'гр. София, бул. „Джеймс Баучер“ № 95-97',
          rep: 'Юлиан Димитров Тодоров (Изпълнителен директор)',
          volume: 'Мажоритарен акционерен пакет',
          level: 1,
        },
        {
          id: 'base:patstroy',
          label: 'ПЪТСТРОЙИНЖЕНЕРИНГ АД',
          tier: 'base',
          tierLabel: 'ОСНОВА · КЪРДЖАЛИЙСКИ ТИТАН',
          badge: 'ОПЕРАТИВНО АД',
          eik: '108001767',
          control: 'Главен изпълнител по ЗОП поддръжка за Област Кърджали и Смолян',
          address: 'гр. Кърджали, ул. „Булаир“ № 1',
          rep: 'Енчо Георгиев Енчев (Изп. директор)',
          volume: '€80,57 млн. договори с АПИ и общини',
          level: 2,
        },
        {
          id: 'conc:vodenitsa',
          label: 'КАРИЕРА „ВОДЕНИЦАТА 4“ (25 ГОДИНИ)',
          tier: 'concession',
          tierLabel: 'ДЪРЖАВЕН РЕСУРС · МЕ',
          badge: 'МЕ КОНЦЕСИЯ',
          eik: 'Концесионен акт 2005 г.',
          control: 'Добив на трахиндацити и строителен камък за пътни настилки',
          address: 'с. Воденица, община Черноочене',
          rep: 'Министерство на енергетиката',
          volume: '25 години концесионен добив',
          level: 3,
        },
      ],
      edges: [
        { source: 'ubo:peshev', target: 'hold:psp', share: '60% акции', note: 'ЗМИП чл. 63 декларация' },
        { source: 'hold:psp', target: 'base:patstroy', share: '99,615% акции', note: 'CR_F_550_L ТРРЮЛНЦ' },
        { source: 'base:patstroy', target: 'conc:vodenitsa', share: '25-г. концесия', note: 'Регистър МЕ' },
      ],
    },
    varna: {
      name: 'Пътища и съоръжения → Пътища и мостове (Варна)',
      concessionFrom: 'eik:176789460',
      uboTo: 'ubo:РОСЕН_ИВАНОВ_КОЛЕЛИЕВ',
      nodes: [
        {
          id: 'ubo:koleliev',
          label: 'РОСЕН ИВАНОВ КОЛЕЛИЕВ',
          tier: 'apex',
          tierLabel: 'ВРЪХ · КРАЕН СОБСТВЕНИК',
          badge: 'UBO (МАЖОРИТАР)',
          eik: 'ФЛ (Краен контрол)',
          control: 'Мажоритарен пакет акции в Пътища и пътни съоръжения АД',
          address: 'гр. Варна, ул. „Цар Симеон I“ № 32',
          rep: 'Действителен собственик чл. 63 ЗМИП',
          volume: '€65,2 млн. ЗОП/ДЗЗД обем във Варненски регион',
          level: 0,
        },
        {
          id: 'hold:varna_hold',
          label: 'ПЪТИЩА И ПЪТНИ СЪОРЪЖЕНИЯ АД',
          tier: 'holding',
          tierLabel: 'ХОЛДИНГ-МАЙКА (ВАРНА)',
          badge: 'ХОЛДИНГ · ЕИК 103280334',
          eik: '103280334',
          control: '100% едноличен собственик на Пътища и мостове ЕООД (CR_F_23_L)',
          address: 'гр. Варна, ул. „Цар Симеон I“ № 32',
          rep: 'Росен Иванов Колелиев (Председател на СД)',
          volume: 'Холдингова консолидация на морски инфраструктурни активи',
          level: 1,
        },
        {
          id: 'base:varna_bridge',
          label: 'ПЪТИЩА И МОСТОВЕ ЕООД',
          tier: 'base',
          tierLabel: 'ОСНОВА · СТРОИТЕЛЕН ЛИДЕР',
          badge: 'ОПЕРАТИВНО ЕООД',
          eik: '813029821',
          control: 'Изпълнител на ключови ЗОП договори за АМ „Хемус“ и Североизтока',
          address: 'гр. Варна, Западна промишлена зона',
          rep: 'Росен Колелиев / Орлин Колелиев (Управители)',
          volume: '€65,2 млн. спечелени обществени поръчки',
          level: 2,
        },
        {
          id: 'conc:suvorovo',
          label: 'КАРИЕРА „СУВОРОВО-2“ (35 ГОДИНИ)',
          tier: 'concession',
          tierLabel: 'ДЪРЖАВЕН РЕСУРС · МЕ',
          badge: 'МЕ КОНЦЕСИЯ',
          eik: 'Концесионен акт 2011 г.',
          control: 'Добив на варовици за пътно строителство и бетонови смеси',
          address: 'гр. Суворово, област Варна',
          rep: 'Министерство на енергетиката',
          volume: '35 години концесионен добив',
          level: 3,
        },
      ],
      edges: [
        { source: 'ubo:koleliev', target: 'hold:varna_hold', share: 'Мажоритарен дял', note: 'ЗМИП чл. 63' },
        { source: 'hold:varna_hold', target: 'base:varna_bridge', share: '100% едноличен', note: 'CR_F_23_L ТРРЮЛНЦ' },
        { source: 'base:varna_bridge', target: 'conc:suvorovo', share: '35-г. концесия', note: 'Регистър МЕ' },
      ],
    },
    boaza: {
      name: 'ИГ Холдинг → Пътинженерингстрой-Т (€705M / Боаза)',
      concessionFrom: 'eik:176789460',
      uboTo: 'eik:835009611',
      nodes: [
        {
          id: 'ubo:ivanov',
          label: 'ГРИГОР ЦВЕТКОВ ИВАНОВ',
          tier: 'apex',
          tierLabel: 'ВРЪХ · КРАЕН АКЦИОНЕР',
          badge: 'UBO (100% ХОЛДИНГ)',
          eik: 'ФЛ (Краен собственик)',
          control: '100% едноличен собственик на капитала на „ИГ Холдинг“ ЕООД',
          address: 'гр. Търговище / гр. София',
          rep: 'Действителен собственик чл. 63 ЗМИП',
          volume: '€705,82 млн. ЗОП/ДЗЗД обем по АМ „Хемус“ и поддръжка',
          level: 0,
        },
        {
          id: 'hold:ig_hold',
          label: 'ИГ ХОЛДИНГ ЕООД',
          tier: 'holding',
          tierLabel: 'ХОЛДИНГ-МАЙКА',
          badge: 'ХОЛДИНГ · ЕИК 206063194',
          eik: '206063194',
          control: 'Мажоритарен собственик на акциите на пътностроителния мега-изпълнител',
          address: 'гр. Търговище, ул. „Васил Левски“ № 4',
          rep: 'Григор Цветков Иванов (Управител)',
          volume: 'Холдингов център за мега-инфраструктурни консорциуми',
          level: 1,
        },
        {
          id: 'base:patinzhenering',
          label: 'ПЪТИНЖЕНЕРИНГСТРОЙ-Т ЕАД',
          tier: 'base',
          tierLabel: 'ОСНОВА · МЕГА-ИЗПЪЛНИТЕЛ ПО ЗОП',
          badge: 'МЕГА-ИЗПЪЛНИТЕЛ',
          eik: '835009611',
          control: 'Първичен строител и съдружник в ДЗЗД „Хемус инвест“ и АПИ лотове',
          address: 'гр. Търговище, ул. „Васил Левски“ № 4',
          rep: 'Тодор Стоянов Тодоров (Изпълнителен директор)',
          volume: '€705,82 млн. договори (директни и консорциуми)',
          level: 2,
        },
        {
          id: 'conc:boaza',
          label: 'КАРИЕРА „БОАЗА“ (25 ГОДИНИ)',
          tier: 'concession',
          tierLabel: 'ДЪРЖАВЕН РЕСУРС · МЕ',
          badge: 'МЕ КОНЦЕСИЯ',
          eik: 'Концесионен акт 2004 г.',
          control: 'Добив на плътни варовици за асфалтови смеси на магистралните трасета',
          address: 'местност „Боаза“, община Търговище',
          rep: 'Министерство на енергетиката',
          volume: '25 години концесионен добив',
          level: 3,
        },
      ],
      edges: [
        { source: 'ubo:ivanov', target: 'hold:ig_hold', share: '100% капитал', note: 'ЗМИП чл. 63 декларация' },
        { source: 'hold:ig_hold', target: 'base:patinzhenering', share: 'Мажоритарен пакет', note: 'CR_F_550_L ТРРЮЛНЦ' },
        { source: 'base:patinzhenering', target: 'conc:boaza', share: '25-г. концесия', note: 'Регистър МЕ' },
      ],
    },
  };

  var currentCaseKey = 'sliven';
  var selectedNodeId = 'ubo:veselin';
  var hoveredNodeId = null;
  var dpr = window.devicePixelRatio || 1;
  var animPulse = 0;
  var animReq = null;

  // Viewport transforms (Pan & Zoom)
  var viewTransform = {
    x: 0,
    y: 0,
    scale: 1,
  };
  var isDragging = false;
  var dragStartX = 0;
  var dragStartY = 0;

  // Colors aligned with NAsvetlo Design Tokens
  var TIER_COLORS = {
    apex: {
      fill: '#059669',
      stroke: '#10b981',
      bg: 'rgba(5, 150, 105, 0.12)',
      text: '#065f46',
    },
    holding: {
      fill: '#d97706',
      stroke: '#f59e0b',
      bg: 'rgba(217, 119, 6, 0.12)',
      text: '#92400e',
    },
    base: {
      fill: '#ac1b18',
      stroke: '#dc2626',
      bg: 'rgba(172, 27, 24, 0.12)',
      text: '#7f1d1d',
    },
    concession: {
      fill: '#7c3aed',
      stroke: '#8b5cf6',
      bg: 'rgba(124, 58, 237, 0.12)',
      text: '#5b21b6',
    },
  };

  function resizeCanvas() {
    var rect = container.getBoundingClientRect();
    var w = Math.max(300, Math.floor(rect.width));
    var h = Math.max(400, Math.floor(rect.height || 480));

    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';

    centerGraph();
    render();
  }

  function getActiveCase() {
    return PYRAMID_CASES[currentCaseKey] || PYRAMID_CASES.sliven;
  }

  function layoutNodes() {
    var activeCase = getActiveCase();
    var nodes = activeCase.nodes;
    var rect = canvas.getBoundingClientRect();
    var width = rect.width || 1000;
    var height = rect.height || 480;

    var levelCount = nodes.length;
    var levelSpacing = Math.min(84, (height - 110) / Math.max(1, levelCount - 1));
    var startY = 60;
    var centerX = width / 2;

    nodes.forEach(function (n, idx) {
      n.x = centerX;
      n.y = startY + idx * levelSpacing;
      // Width tapers like a pyramid: top node narrowest, bottom widest
      n.w = Math.min(width - 40, Math.max(360, 420 + idx * 65));
      n.h = 48;
    });
  }

  function centerGraph() {
    viewTransform.x = 0;
    viewTransform.y = 0;
    viewTransform.scale = 1;
    layoutNodes();
  }

  function render() {
    ctx.save();
    ctx.scale(dpr, dpr);

    var rect = canvas.getBoundingClientRect();
    var w = rect.width;
    var h = rect.height;

    // Clear background
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    ctx.fillStyle = isDark ? '#141416' : '#f7f7f9';
    ctx.fillRect(0, 0, w, h);

    // Subtle background grid
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.04)';
    ctx.lineWidth = 1;
    var gridSize = 32;
    for (var gx = 0; gx < w; gx += gridSize) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (var gy = 0; gy < h; gy += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(viewTransform.x, viewTransform.y);
    ctx.scale(viewTransform.scale, viewTransform.scale);

    var activeCase = getActiveCase();
    var nodes = activeCase.nodes;
    var edges = activeCase.edges;
    var nodeMap = {};
    nodes.forEach(function (n) { nodeMap[n.id] = n; });

    // 1. Draw Edges (Top-down arrows with animated flow particles)
    edges.forEach(function (e, eIdx) {
      var src = nodeMap[e.source];
      var tgt = nodeMap[e.target];
      if (!src || !tgt) return;

      var x1 = src.x;
      var y1 = src.y + src.h / 2;
      var x2 = tgt.x;
      var y2 = tgt.y - tgt.h / 2;

      // Draw dashed connector line
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();

      // Flow particle animation downwards
      var t = ((animPulse * 0.015) + (eIdx * 0.22)) % 1;
      var px = x1 + (x2 - x1) * t;
      var py = y1 + (y2 - y1) * t;

      ctx.save();
      ctx.fillStyle = '#ac1b18';
      ctx.shadowColor = 'rgba(172, 27, 24, 0.6)';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Edge badge text in center
      var midX = (x1 + x2) / 2;
      var midY = (y1 + y2) / 2;
      ctx.save();
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      var textW = ctx.measureText(e.share).width;
      ctx.fillStyle = isDark ? '#1f2023' : '#ffffff';
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.15)';
      ctx.lineWidth = 1;
      roundRect(ctx, midX - textW / 2 - 6, midY - 9, textW + 12, 18, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? '#e0e0e0' : '#4a5568';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(e.share, midX, midY);
      ctx.restore();
    });

    // 2. Draw Nodes (Trapezoids / Tiers)
    nodes.forEach(function (n) {
      var isHovered = (hoveredNodeId === n.id);
      var isSelected = (selectedNodeId === n.id);
      var colors = TIER_COLORS[n.tier] || TIER_COLORS.holding;

      var nx = n.x - n.w / 2;
      var ny = n.y - n.h / 2;

      ctx.save();
      // Outer glow if hovered or selected
      if (isSelected || isHovered) {
        ctx.shadowColor = colors.stroke;
        ctx.shadowBlur = isSelected ? 14 : 8;
      }

      // Card Body
      ctx.fillStyle = isDark ? '#1a1b1e' : '#ffffff';
      ctx.strokeStyle = isSelected ? colors.stroke : (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)');
      ctx.lineWidth = isSelected ? 2.5 : 1;
      roundRect(ctx, nx, ny, n.w, n.h, 6);
      ctx.fill();
      ctx.stroke();

      // Left Accent Strip
      ctx.fillStyle = colors.fill;
      roundRectPartial(ctx, nx, ny, 5, n.h, 6, true, false, false, true);
      ctx.fill();

      // EIK Badge (Right side)
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = isDark ? '#9ca3af' : '#6b7280';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      var eikText = truncate(ctx, n.eik, Math.max(100, n.w * 0.36));
      var eikW = ctx.measureText(eikText).width;
      ctx.fillText(eikText, nx + n.w - 12, ny + 7);

      // Tier Step Pill (Upper corner)
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.fill;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(truncate(ctx, n.tierLabel, Math.max(110, n.w - eikW - 36)), nx + 14, ny + 7);

      // Value / Contracts (Right bottom)
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = colors.fill;
      ctx.textAlign = 'right';
      var volShort = n.shortVolume || n.volume.split('·')[0].split('+')[0].trim();
      var volText = truncate(ctx, volShort, Math.max(120, n.w * 0.44));
      var volW = ctx.measureText(volText).width;
      ctx.fillText(volText, nx + n.w - 12, ny + 25);

      // Node Label
      ctx.font = '700 12.5px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = isDark ? '#f0f0f3' : '#111827';
      ctx.textAlign = 'left';
      var maxLabelWidth = Math.max(120, n.w - volW - 36);
      var displayLabel = truncate(ctx, n.label, maxLabelWidth);
      ctx.fillText(displayLabel, nx + 14, ny + 23);

      ctx.restore();
    });

    ctx.restore();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function roundRectPartial(ctx, x, y, w, h, r, tl, tr, br, bl) {
    ctx.beginPath();
    ctx.moveTo(x + (tl ? r : 0), y);
    ctx.lineTo(x + w - (tr ? r : 0), y);
    if (tr) ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.lineTo(x + w, y + h - (br ? r : 0));
    if (br) ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.lineTo(x + (bl ? r : 0), y + h);
    if (bl) ctx.arcTo(x, y + h, x, y, r);
    ctx.lineTo(x, y + (tl ? r : 0));
    if (tl) ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function truncate(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    var truncated = text;
    while (truncated.length > 3 && ctx.measureText(truncated + '...').width > maxW) {
      truncated = truncated.slice(0, -1);
    }
    return truncated + '...';
  }

  function hitTest(x, y) {
    var activeCase = getActiveCase();
    var nodes = activeCase.nodes;
    var clickX = (x - viewTransform.x) / viewTransform.scale;
    var clickY = (y - viewTransform.y) / viewTransform.scale;

    for (var i = nodes.length - 1; i >= 0; i--) {
      var n = nodes[i];
      if (
        clickX >= n.x - n.w / 2 &&
        clickX <= n.x + n.w / 2 &&
        clickY >= n.y - n.h / 2 &&
        clickY <= n.y + n.h / 2
      ) {
        return n;
      }
    }
    return null;
  }

  function selectNode(n) {
    if (!n) return;
    selectedNodeId = n.id;
    if (hudTitle) {
      hudTitle.textContent = n.tierLabel + ' · ' + n.label;
    }

    if (drawer) {
      drawer.hidden = false;
      if (dBadge) dBadge.textContent = n.badge;
      if (dName) dName.textContent = n.label;
      if (dEik) dEik.textContent = n.eik.startsWith('ЕИК') ? n.eik : 'ИД: ' + n.eik;
      if (dControl) dControl.textContent = n.control;
      if (dAddress) dAddress.textContent = n.address;
      if (dRep) dRep.textContent = n.rep;
      if (dVolumeLbl) {
        if (n.tier === 'base') {
          dVolumeLbl.textContent = 'Директни ЗОП / ДЗЗД договори (титуляр):';
        } else if (n.tier === 'concession') {
          dVolumeLbl.textContent = 'Държавен концесионен актив (МЕ):';
        } else {
          dVolumeLbl.textContent = 'Консолидиран обем на групата (чрез дъщерни дружества):';
        }
      }
      if (dVolume) dVolume.textContent = n.volume;
    }
    render();
  }

  function switchCase(caseKey) {
    if (!PYRAMID_CASES[caseKey]) return;
    currentCaseKey = caseKey;
    var c = PYRAMID_CASES[caseKey];

    // Update buttons
    var buttons = document.querySelectorAll('.piramida-select-btn');
    buttons.forEach(function (b) {
      if (b.getAttribute('data-chain') === caseKey) {
        b.classList.add('is-active');
      } else {
        b.classList.remove('is-active');
      }
    });

    // Update master trace button deep links
    if (masterTraceBtn) {
      masterTraceBtn.setAttribute('data-from', c.concessionFrom);
      masterTraceBtn.setAttribute('data-to', c.uboTo);
    }

    // Default select apex
    selectedNodeId = c.nodes[0] ? c.nodes[0].id : null;
    selectNode(c.nodes[0]);
    centerGraph();
  }

  // Event Listeners
  canvas.addEventListener('mousemove', function (e) {
    var rect = canvas.getBoundingClientRect();
    var mx = e.clientX - rect.left;
    var my = e.clientY - rect.top;

    if (isDragging) {
      viewTransform.x += mx - dragStartX;
      viewTransform.y += my - dragStartY;
      dragStartX = mx;
      dragStartY = my;
      render();
      return;
    }

    var hit = hitTest(mx, my);
    if (hit) {
      canvas.style.cursor = 'pointer';
      if (hoveredNodeId !== hit.id) {
        hoveredNodeId = hit.id;
        render();
      }
    } else {
      canvas.style.cursor = 'grab';
      if (hoveredNodeId !== null) {
        hoveredNodeId = null;
        render();
      }
    }
  });

  canvas.addEventListener('mousedown', function (e) {
    var rect = canvas.getBoundingClientRect();
    var mx = e.clientX - rect.left;
    var my = e.clientY - rect.top;

    var hit = hitTest(mx, my);
    if (hit) {
      selectNode(hit);
    } else {
      isDragging = true;
      dragStartX = mx;
      dragStartY = my;
      canvas.style.cursor = 'grabbing';
    }
  });

  window.addEventListener('mouseup', function () {
    if (isDragging) {
      isDragging = false;
      canvas.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var mx = e.clientX - rect.left;
    var my = e.clientY - rect.top;

    var zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
    var newScale = Math.min(2.0, Math.max(0.65, viewTransform.scale * zoomFactor));

    viewTransform.x = mx - (mx - viewTransform.x) * (newScale / viewTransform.scale);
    viewTransform.y = my - (my - viewTransform.y) * (newScale / viewTransform.scale);
    viewTransform.scale = newScale;

    render();
  }, { passive: false });

  // Selector Buttons
  document.querySelectorAll('.piramida-select-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var chain = btn.getAttribute('data-chain');
      switchCase(chain);
    });
  });

  // Table rows 1-click select
  document.querySelectorAll('.piramida-table-wrap tbody tr').forEach(function (tr, idx) {
    tr.style.cursor = 'pointer';
    tr.addEventListener('click', function () {
      var keys = ['boaza', 'sliven', 'trace', 'kardzhali', 'sliven', 'varna', 'sliven'];
      if (keys[idx]) {
        switchCase(keys[idx]);
        container.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  if (closeDetailBtn && drawer) {
    closeDetailBtn.addEventListener('click', function () {
      drawer.hidden = true;
    });
  }

  // Animation Loop
  function animate() {
    animPulse++;
    render();
    animReq = requestAnimationFrame(animate);
  }

  // ResizeObserver
  if (window.ResizeObserver) {
    new ResizeObserver(function () { resizeCanvas(); }).observe(container);
  } else {
    window.addEventListener('resize', resizeCanvas);
  }

  // Init
  resizeCanvas();
  switchCase('sliven');
  animate();
})();
