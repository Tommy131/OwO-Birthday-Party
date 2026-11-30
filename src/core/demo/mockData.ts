import type {
  DanmuMessage,
  GeoPlace,
  HostInvitationItem,
  MissionCardItem,
  PolaroidPhotoItem,
  PublicSetupStatus,
  RoomInfo,
  RoomMember,
  TriviaQuestionItem,
  UndercoverWordPair,
  UserProfile,
} from "@domain/types";
import { MOCK_POLAROID_ART } from "./mockAssets";

export const DEMO_HOST_USER: UserProfile = {
  id: "demo-host-1",
  ssoSub: "demo-sub-host",
  username: "birthday_host",
  displayName: "Tommy (Host)",
  email: "host@party.local",
  role: "host",
  preferredLocale: "zh-CN",
};

export const DEMO_GUEST_USER: UserProfile = {
  id: "demo-guest-2",
  ssoSub: "demo-sub-guest-de",
  username: "lina_muc",
  displayName: "Lina (Guest)",
  email: "lina@party.local",
  role: "guest",
  preferredLocale: "de",
};

export const DEMO_INITIAL_SETUP: PublicSetupStatus = {
  setupCompleted: false,
  firstUserOnlyAdmin: true,
  roomCreationPolicy: "admin_only",
  hasAnyUser: false,
  updatedAt: "2026-11-30T21:00:00.000Z",
};

export const DEMO_ROOM: RoomInfo = {
  id: "demo-room-1",
  code: "BDAY26",
  name: "Living Room Birthday Stage",
  hostUserId: DEMO_HOST_USER.id,
  status: "open",
  createdAt: "2026-11-30T21:05:00.000Z",
};

export const DEMO_MEMBERS: RoomMember[] = [
  { userId: "demo-host-1", username: "birthday_host", displayName: "Tommy", role: "host", preferredLocale: "zh-CN", joinedAt: "2026-11-30T21:05:00.000Z" },
  { userId: "demo-guest-2", username: "lina_muc", displayName: "Lina", role: "guest", preferredLocale: "de", joinedAt: "2026-11-30T21:06:00.000Z" },
  { userId: "demo-guest-3", username: "budi_jkt", displayName: "Budi", role: "guest", preferredLocale: "id", joinedAt: "2026-11-30T21:07:00.000Z" },
  { userId: "demo-guest-4", username: "alex_ldn", displayName: "Alex", role: "guest", preferredLocale: "en", joinedAt: "2026-11-30T21:08:00.000Z" },
  { userId: "demo-guest-5", username: "mia_sh", displayName: "Mia", role: "guest", preferredLocale: "zh-CN", joinedAt: "2026-11-30T21:09:00.000Z" },
  { userId: "demo-guest-6", username: "lukas_ber", displayName: "Lukas", role: "guest", preferredLocale: "de", joinedAt: "2026-11-30T21:10:00.000Z" },
  { userId: "demo-guest-7", username: "sari_bali", displayName: "Sari", role: "guest", preferredLocale: "id", joinedAt: "2026-11-30T21:11:00.000Z" },
  { userId: "demo-guest-8", username: "chloe_ny", displayName: "Chloe", role: "guest", preferredLocale: "en", joinedAt: "2026-11-30T21:12:00.000Z" },
  { userId: "demo-guest-9", username: "kevin_gz", displayName: "Kevin", role: "guest", preferredLocale: "zh-CN", joinedAt: "2026-11-30T21:13:00.000Z" },
  { userId: "demo-guest-10", username: "nina_hh", displayName: "Nina", role: "guest", preferredLocale: "de", joinedAt: "2026-11-30T21:14:00.000Z" },
];

export const DEMO_OSM_PLACES: GeoPlace[] = [
  {
    shortLabel: "Marienplatz 1, Munich",
    displayName: "Marienplatz 1, Altstadt-Lehel, 80331 München, Germany",
    lat: 48.137154,
    lng: 11.576124,
  },
  {
    shortLabel: "Englischer Garten, Munich",
    displayName: "Englischer Garten, Schwabing-Freimann, München, Germany",
    lat: 48.164232,
    lng: 11.605593,
  },
  {
    shortLabel: "Sendlinger Tor, Munich",
    displayName: "Sendlinger-Tor-Platz, Ludwigsvorstadt-Isarvorstadt, München, Germany",
    lat: 48.13405,
    lng: 11.56735,
  },
  {
    shortLabel: "Alexanderplatz, Berlin",
    displayName: "Alexanderplatz, Mitte, 10178 Berlin, Germany",
    lat: 52.521918,
    lng: 13.413215,
  },
];

export const DEMO_INVITATIONS: HostInvitationItem[] = [
  {
    invitation: {
      id: "demo-inv-1",
      code: "MUC2026A",
      eventTitle: {
        en: "Tommy's Birthday Rooftop Party",
        "zh-CN": "Tommy 的生日天台狂欢夜",
        de: "Tommys Geburtstags-Rooftop-Party",
        id: "Pesta Rooftop Ulang Tahun Tommy",
      },
      eventTimeUtc: "2026-12-05T18:30:00.000Z",
      location: "Marienplatz 1, Munich",
      locationLat: 48.137154,
      locationLng: 11.576124,
      locationDisplayName: "Marienplatz 1, Altstadt-Lehel, 80331 München, Germany",
      welcomeMessage: {
        en: "Come celebrate with Polaroids, snacks, and late-night Werewolf!",
        "zh-CN": "带上好心情来拍拍立得、吃蛋糕、通宵狼人杀吧！",
        de: "Komm vorbei zu Polaroids, Snacks und einer langen Runde Werwolf!",
        id: "Ayo rayakan dengan foto Polaroid, camilan, dan main Werewolf bareng!",
      },
      customNoteHtml:
        "<h3>Dress Code &amp; Tips</h3><ul><li><strong>Smart Casual</strong> + something warm for the rooftop!</li><li>Bring your favorite snack to share (no peanuts please).</li></ul><blockquote>Can't wait to celebrate together!</blockquote>",
      createdAt: "2026-11-28T14:00:00.000Z",
    },
    shareUrl: "http://127.0.0.1:5174/invite/MUC2026A?demo=1",
    rsvps: [
      {
        id: "rsvp-1",
        invitationId: "demo-inv-1",
        userId: "demo-guest-2",
        displayName: "Lina",
        username: "lina_muc",
        status: "attending",
        preferredLocale: "de",
        dietaryNote: "Vegetarian",
        wishMessage: "Alles Gute! Ich bringe Brezeln mit!",
        updatedAt: "2026-11-29T10:15:00.000Z",
      },
      {
        id: "rsvp-2",
        invitationId: "demo-inv-1",
        userId: "demo-guest-3",
        displayName: "Budi",
        username: "budi_jkt",
        status: "attending",
        preferredLocale: "id",
        dietaryNote: "No pork",
        wishMessage: "Selamat ulang tahun! Sampai ketemu di pesta!",
        updatedAt: "2026-11-29T12:40:00.000Z",
      },
      {
        id: "rsvp-3",
        invitationId: "demo-inv-1",
        userId: "demo-guest-4",
        displayName: "Alex",
        username: "alex_ldn",
        status: "maybe",
        preferredLocale: "en",
        dietaryNote: "",
        wishMessage: "Might arrive 20 mins late after my train!",
        updatedAt: "2026-11-30T09:20:00.000Z",
      },
    ],
    summary: { attending: 2, maybe: 1, declined: 0 },
  },
];

export const DEMO_POLAROIDS: PolaroidPhotoItem[] = [
  {
    id: "pol-1",
    imageUrl: MOCK_POLAROID_ART.candleCake,
    naturalWidth: 420,
    naturalHeight: 580,
    authorName: "Mia",
    authorLocale: "zh-CN",
    caption: {
      en: "Candlelight Birthday Cake",
      "zh-CN": "点亮蜡烛的一刻",
      de: "Kerzenlicht-Geburtstagstorte",
      id: "Kue Ulang Tahun Penuh Lilin",
    },
    wishOriginal: "祝你新的一岁代码零 Bug，旅途天天好天气！",
    wishTranslations: {
      "zh-CN": "祝你新的一岁代码零 Bug，旅途天天好天气！",
      en: "Wishing you zero-bug code and sunny skies on every trip this year!",
      de: "Alles Gute für ein Jahr ohne Bugs und immer bestes Reisewetter!",
      id: "Semoga tahun barumu bebas bug dan selalu cerah di setiap perjalanan!",
    },
    takenAtLabel: "21:15",
    x: 60,
    y: 55,
    zIndex: 1,
    tiltDeg: -3.2,
    reactionUsers: {
      cake: ["demo-guest-2", "demo-guest-3", "demo-guest-4"],
      party: ["demo-guest-5"],
      heart: ["demo-host-1", "demo-guest-2"],
      fire: [],
    },
  },
  {
    id: "pol-2",
    imageUrl: MOCK_POLAROID_ART.cheersTable,
    naturalWidth: 500,
    naturalHeight: 500,
    authorName: "Lina",
    authorLocale: "de",
    caption: {
      en: "Four Languages, One Toast!",
      "zh-CN": "四种语言一起干杯！",
      de: "Vier Sprachen, ein Prost!",
      id: "Empat Bahasa, Satu Bersulang!",
    },
    wishOriginal: "Auf noch viele gemeinsame Abende in München!",
    wishTranslations: {
      de: "Auf noch viele gemeinsame Abende in München!",
      en: "Here is to many more nights together in Munich!",
      "zh-CN": "敬我们在慕尼黑的无数个欢乐夜晚！",
      id: "Untuk banyak malam seru bersama lagi di Munich!",
    },
    takenAtLabel: "21:24",
    x: 345,
    y: 95,
    zIndex: 2,
    tiltDeg: 2.4,
    reactionUsers: {
      cake: [],
      party: ["demo-guest-2", "demo-guest-4", "demo-guest-6"],
      heart: ["demo-guest-3"],
      fire: ["demo-guest-5"],
    },
  },
  {
    id: "pol-3",
    imageUrl: MOCK_POLAROID_ART.munichNight,
    naturalWidth: 720,
    naturalHeight: 380,
    authorName: "Lukas",
    authorLocale: "de",
    caption: {
      en: "Munich Rooftop Panorama",
      "zh-CN": "慕尼黑天台全景夜景",
      de: "München Rooftop-Panorama",
      id: "Panorama Malam Munich",
    },
    wishOriginal: "Bleib genau so neugierig und herzlich wie du bist!",
    wishTranslations: {
      de: "Bleib genau so neugierig und herzlich wie du bist!",
      en: "Stay just as curious and warm-hearted as you are!",
      "zh-CN": "愿你永远保持这份好奇心和温暖！",
      id: "Tetaplah menjadi dirimu yang penuh rasa ingin tahu dan hangat!",
    },
    takenAtLabel: "21:42",
    x: 685,
    y: 65,
    zIndex: 3,
    tiltDeg: -1.8,
    reactionUsers: {
      cake: ["demo-guest-7"],
      party: ["demo-guest-8"],
      heart: ["demo-guest-9", "demo-guest-10"],
      fire: ["demo-guest-2"],
    },
  },
  {
    id: "pol-4",
    imageUrl: MOCK_POLAROID_ART.werewolfNight,
    naturalWidth: 600,
    naturalHeight: 450,
    authorName: "Budi",
    authorLocale: "id",
    caption: {
      en: "AI Narrator Werewolf Round 3",
      "zh-CN": "AI 旁白狼人杀第三局",
      de: "Werwolf Runde 3 mit KI-Erzähler",
      id: "Werewolf Ronde 3 Bersama Narator AI",
    },
    wishOriginal: "Seru banget main Werewolf tanpa ada yang harus jadi wasit sendirian!",
    wishTranslations: {
      id: "Seru banget main Werewolf tanpa ada yang harus jadi wasit sendirian!",
      en: "So fun playing Werewolf without sacrificing one friend as the referee!",
      "zh-CN": "大家都能一起上桌玩狼人杀太爽了，终于没人被迫只当法官！",
      de: "Richtig stark, dass alle mitspielen können und die KI moderiert!",
    },
    takenAtLabel: "21:55",
    x: 90,
    y: 505,
    zIndex: 4,
    tiltDeg: 3.1,
    reactionUsers: {
      cake: [],
      party: ["demo-guest-3", "demo-guest-4"],
      heart: ["demo-guest-5"],
      fire: ["demo-guest-6", "demo-guest-7", "demo-guest-8"],
    },
  },
  {
    id: "pol-5",
    imageUrl: MOCK_POLAROID_ART.friendsPicnic,
    naturalWidth: 440,
    naturalHeight: 560,
    authorName: "Alex",
    authorLocale: "en",
    caption: {
      en: "Throwback Summer Picnic",
      "zh-CN": "去年夏天的草坪野餐",
      de: "Sommer-Picknick-Erinnerung",
      id: "Kenangan Piknik Musim Panas",
    },
    wishOriginal: "Happy Birthday! Can't believe we've known each other for 5 years already.",
    wishTranslations: {
      en: "Happy Birthday! Can't believe we've known each other for 5 years already.",
      "zh-CN": "生日快乐！不敢相信我们居然已经认识五年啦。",
      de: "Alles Gute! Kaum zu glauben, dass wir uns schon fünf Jahre kennen.",
      id: "Selamat ulang tahun! Tidak terasa kita sudah berteman 5 tahun.",
    },
    takenAtLabel: "22:10",
    x: 425,
    y: 455,
    zIndex: 5,
    tiltDeg: -2.4,
    reactionUsers: {
      cake: ["demo-guest-4"],
      party: [],
      heart: ["demo-guest-2", "demo-guest-3", "demo-guest-9"],
      fire: [],
    },
  },
  {
    id: "pol-6",
    imageUrl: MOCK_POLAROID_ART.fireworksFinale,
    naturalWidth: 640,
    naturalHeight: 420,
    authorName: "Sari",
    authorLocale: "id",
    caption: {
      en: "Midnight Sparklers",
      "zh-CN": "零点许愿烟火",
      de: "Wunderkerzen um Mitternacht",
      id: "Kembang Api Tengah Malam",
    },
    wishOriginal: "Semoga semua impianmu tahun ini terwujud satu per satu!",
    wishTranslations: {
      id: "Semoga semua impianmu tahun ini terwujud satu per satu!",
      en: "May every single wish you make tonight come true one by one!",
      "zh-CN": "愿你今晚许下的每一个愿望都一一成真！",
      de: "Möge jeder deiner Geburtstagswünsche in Erfüllung gehen!",
    },
    takenAtLabel: "22:28",
    x: 720,
    y: 430,
    zIndex: 6,
    tiltDeg: 1.9,
    reactionUsers: {
      cake: ["demo-guest-2", "demo-guest-5"],
      party: ["demo-guest-3"],
      heart: ["demo-guest-7", "demo-guest-8"],
      fire: ["demo-guest-9"],
    },
  },
];

export const DEMO_UNDERCOVER_PAIRS: UndercoverWordPair[] = [
  {
    id: "bubble-tea-latte",
    category: "drinks",
    civilian: {
      en: "Bubble Tea",
      "zh-CN": "珍珠奶茶",
      de: "Bubble Tea",
      id: "Boba Milk Tea",
    },
    undercover: {
      en: "Iced Latte",
      "zh-CN": "冰拿铁",
      de: "Eiskaffee Latte",
      id: "Es Kopi Latte",
    },
  },
  {
    id: "hotpot-bbq",
    category: "food",
    civilian: {
      en: "Hot Pot",
      "zh-CN": "火锅",
      de: "Feuertopf (Hot Pot)",
      id: "Steamboat / Hot Pot",
    },
    undercover: {
      en: "Korean BBQ",
      "zh-CN": "烤肉",
      de: "Tischgrill (BBQ)",
      id: "Barbekyu (BBQ)",
    },
  },
];

export const DEMO_MISSIONS: MissionCardItem[] = [
  {
    id: "mis-1",
    title: {
      en: "Four-Language Cheers",
      "zh-CN": "跨语干杯挑战",
      de: "Vier-Sprachen-Prost",
      id: "Tantangan Bersulang 4 Bahasa",
    },
    detail: {
      en: "Learn how to say 'Cheers!' from a friend whose native language differs from yours and snap a Polaroid together.",
      "zh-CN": "找一位母语不同的朋友教你用他的语言说“干杯”，并一起拍一张拍立得！",
      de: "Lerne 'Prost!' in einer anderen Muttersprache eines Freundes und macht ein Polaroid.",
      id: "Pelajari kata 'Bersulang!' dalam bahasa teman lain dan foto Polaroid bareng.",
    },
    points: 20,
  },
  {
    id: "mis-2",
    title: {
      en: "Secret Compliment Relay",
      "zh-CN": "悄悄夸夸接力",
      de: "Geheime Kompliment-Kette",
      id: "Estafet Pujian Rahasia",
    },
    detail: {
      en: "Write a birthday wish on someone else's Polaroid card in a language you just learned tonight.",
      "zh-CN": "在某张拍立得背面，用今晚刚学会的一句外语写下生日祝福！",
      de: "Schreibe einen Geburtstagswunsch auf eine Polaroid-Rückseite in einer neuen Sprache.",
      id: "Tulis ucapan ulang tahun di balik kartu Polaroid dengan bahasa yang baru kamu pelajari.",
    },
    points: 25,
  },
  {
    id: "mis-3",
    title: {
      en: "Birthday Host Fact Finder",
      "zh-CN": "寿星小侦探",
      de: "Geburtstags-Detektiv",
      id: "Detektif Tuan Rumah",
    },
    detail: {
      en: "Find out which city the birthday host wants to visit next and team up for Trivia!",
      "zh-CN": "打听寿星今年最想去旅行的城市，组队冲刺快问快答冠军！",
      de: "Finde heraus, welche Stadt das Geburtstagskind als Nächstes besuchen möchte!",
      id: "Cari tahu kota mana yang paling ingin dikunjungi tuan rumah tahun ini!",
    },
    points: 15,
  },
];

export const DEMO_TRIVIA: TriviaQuestionItem[] = [
  {
    id: "triv-1",
    question: {
      en: "Which late-night snack does the birthday host never say no to?",
      "zh-CN": "寿星无论几点都绝对不会拒绝的夜宵是什么？",
      de: "Zu welchem Mitternachtssnack sagt das Geburtstagskind niemals Nein?",
      id: "Camilan tengah malam apa yang tidak pernah ditolak tuan rumah?",
    },
    options: {
      en: ["Bubble Tea & Fries", "Cold Salad", "Plain Oatmeal", "Celery Juice"],
      "zh-CN": ["珍珠奶茶配炸鸡", "冰镇纯沙拉", "白水燕麦片", "西芹汁"],
      de: ["Bubble Tea & Pommes", "Kalter Salat", "Haferbrei", "Selleriesaft"],
      id: ["Boba & Kentang Goreng", "Salad Dingin", "Oatmeal Tawar", "Jus Seledri"],
    },
    correctIndex: 0,
    funFact: {
      en: "100% accurate — especially after a 40-minute Werewolf round!",
      "zh-CN": "完全正确！尤其在玩完一局 40 分钟狼人杀之后！",
      de: "Volltreffer — besonders nach einer langen Werwolf-Runde!",
      id: "Benar sekali — apalagi setelah satu ronde panjang Werewolf!",
    },
  },
  {
    id: "triv-2",
    question: {
      en: "How many native languages are spoken at tonight's party table?",
      "zh-CN": "今晚聚会现场朋友们一共覆盖了几种主要语言？",
      de: "Wie viele Sprachen sind heute Abend am Partytisch vertreten?",
      id: "Ada berapa bahasa utama yang digunakan teman-teman di pesta malam ini?",
    },
    options: {
      en: ["2 languages", "3 languages", "4 languages (DE/EN/ZH/ID)", "1 language"],
      "zh-CN": ["2 种语言", "3 种语言", "4 种语言（德/英/中/印尼）", "1 种语言"],
      de: ["2 Sprachen", "3 Sprachen", "4 Sprachen (DE/EN/ZH/ID)", "1 Sprache"],
      id: ["2 bahasa", "3 bahasa", "4 bahasa (DE/EN/ZH/ID)", "1 bahasa"],
    },
    correctIndex: 2,
    funFact: {
      en: "German, English, Chinese, and Indonesian — all live-synced in this app!",
      "zh-CN": "德语、英语、中文和印尼语——全部已在派对系统里实时打通！",
      de: "Deutsch, Englisch, Chinesisch und Indonesisch — alle live synchronisiert!",
      id: "Jerman, Inggris, Mandarin, dan Indonesia — semuanya tersinkronisasi!",
    },
  },
];

export const DEMO_DANMU_INITIAL: DanmuMessage[] = [
  { id: "dm-1", author: "Lina", locale: "de", text: "Alles Gute zum Geburtstag! 🎉" },
  { id: "dm-2", author: "Budi", locale: "id", text: "Selamat ulang tahun Tommy! 🎂" },
  { id: "dm-3", author: "Mia", locale: "zh-CN", text: "祝寿星永远 18 岁，快乐加倍！✨" },
  { id: "dm-4", author: "Alex", locale: "en", text: "Best multilingual party ever! 🥳" },
];
