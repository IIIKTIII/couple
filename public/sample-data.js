/**
 * Pre-loaded charming sample data with inline SVG postcard illustrations
 * so the site looks warm and complete immediately (even offline).
 */
(function (global) {
  function makePostcardSVG({ title, subtitle, bg1, bg2, accent, emoji }) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="600" fill="url(#g)"/>
      <circle cx="660" cy="130" r="95" fill="${accent}" opacity="0.28"/>
      <circle cx="150" cy="490" r="140" fill="#ffffff" opacity="0.16"/>
      <path d="M0 440 Q220 360 440 430 T800 400 L800 600 L0 600 Z" fill="#2d2424" opacity="0.14"/>
      <rect x="44" y="44" width="712" height="512" rx="24" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2.5"/>
      <text x="400" y="255" text-anchor="middle" font-size="96">${emoji}</text>
      <text x="400" y="365" text-anchor="middle" fill="#ffffff" font-family="Noto Serif TC, serif" font-size="42" font-weight="700">${title}</text>
      <text x="400" y="418" text-anchor="middle" fill="#ffffff" fill-opacity="0.9" font-family="Noto Sans TC, sans-serif" font-size="24">${subtitle}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  function createSampleData() {
    const imgJiufen = makePostcardSVG({
      title: '九份山城紅燈籠',
      subtitle: '傍晚起霧配芋圓，超浪漫',
      bg1: '#d96b52',
      bg2: '#7a3b4e',
      accent: '#ffd166',
      emoji: '🏮',
    });

    const imgTamsui = makePostcardSVG({
      title: '淡水河岸金色夕陽',
      subtitle: '吹著海風牽手散步到天黑',
      bg1: '#f09d67',
      bg2: '#d46a7e',
      accent: '#fff3b0',
      emoji: '🌅',
    });

    const imgTainan = makePostcardSVG({
      title: '台南國華街美食巡禮',
      subtitle: '牛肉湯、碗粿、布丁全部收服',
      bg1: '#e08e5a',
      bg2: '#b85d56',
      accent: '#ffe5b4',
      emoji: '🍜',
    });

    const imgYilan = makePostcardSVG({
      title: '宜蘭外澳看海喝咖啡',
      subtitle: '聽海浪聲發呆一整個下午',
      bg1: '#6497b1',
      bg2: '#5d8a78',
      accent: '#fefae0',
      emoji: '🌊',
    });

    return {
      settings: {
        siteTitle: '我們的小宇宙',
        partnerA: '小宇',
        partnerB: '小晴',
        anniversary: '2025-05-20',
      },
      places: [
        {
          id: 'p-jiufen',
          name: '九份老街 · 阿妹茶樓',
          city: '新北市瑞芳區',
          lat: 25.1099,
          lng: 121.8452,
          status: 'visited',
          date: '2026-08-15',
          category: '旅行',
          rating: 5,
          note: '傍晚六點紅燈籠全部亮起來的時候超美！兩個人分食一碗綜合芋圓冰，雖然下了一點小雨但撐同一把傘更有氣氛。',
        },
        {
          id: 'p-tamsui',
          name: '淡水漁人碼頭情人橋',
          city: '新北市淡水區',
          lat: 25.1828,
          lng: 121.4106,
          status: 'visited',
          date: '2026-07-04',
          category: '約會',
          rating: 5,
          note: '幸運遇到超完美的橘紅色晚霞！在橋上拍了好多合照，回程還買了阿給和魚丸湯。',
        },
        {
          id: 'p-tainan',
          name: '台南國華街＆神農街',
          city: '台南市中西區',
          lat: 22.9965,
          lng: 120.1973,
          status: 'visited',
          date: '2026-10-10',
          category: '美食',
          rating: 5,
          note: '從早上七點的溫體牛肉湯一路吃到晚上的神農街酒吧，肚子超撐但心靈超滿足！',
        },
        {
          id: 'p-yilan',
          name: '宜蘭外澳海灘咖啡館',
          city: '宜蘭縣頭城鎮',
          lat: 24.8774,
          lng: 121.8414,
          status: 'visited',
          date: '2026-09-19',
          category: '咖啡廳',
          rating: 4,
          note: '看著龜山島喝冰拿鐵，風很大但很舒服，還拍到有人在衝浪。',
        },
        {
          id: 'p-alishan',
          name: '阿里山祝山日出',
          city: '嘉義縣阿里山鄉',
          lat: 23.5105,
          lng: 120.8178,
          status: 'wishlist',
          date: '2027-01-01',
          category: '旅行',
          rating: 5,
          note: '想一起早起搭森鐵小火車看雲海跟日出！記得要帶超保暖的外套。',
        },
      ],
      photos: [
        {
          id: 'ph-1',
          dataUrl: imgJiufen,
          caption: '九份紅燈籠亮起的那一刻，像走進動畫世界',
          date: '2026-08-15',
          category: '旅行',
          placeId: 'p-jiufen',
        },
        {
          id: 'ph-2',
          dataUrl: imgTamsui,
          caption: '淡水夕陽下的剪影，風吹得好溫柔',
          date: '2026-07-04',
          category: '約會',
          placeId: 'p-tamsui',
        },
        {
          id: 'ph-3',
          dataUrl: imgTainan,
          caption: '台南美食馬拉松！每攤都想再回訪',
          date: '2026-10-10',
          category: '美食',
          placeId: 'p-tainan',
        },
        {
          id: 'ph-4',
          dataUrl: imgYilan,
          caption: '面海第一排的咖啡時光，遠遠看得到龜山島',
          date: '2026-09-19',
          category: '旅行',
          placeId: 'p-yilan',
        },
      ],
      trips: [
        {
          id: 'tr-1',
          title: '北海岸＆九份山城一日微旅行',
          startDate: '2026-08-15',
          endDate: '2026-08-15',
          mood: '🌦️ 微雨但超浪漫',
          summary: '臨時起意的週末小旅行，先去淡水看海，傍晚直奔九份看點燈，雖然走了好多階梯但一路上笑個不停。',
          coverUrl: imgJiufen,
          stops: [
            { time: '14:00', title: '淡水河岸散步喝飲料', placeId: 'p-tamsui' },
            { time: '17:30', title: '抵達九份老街吃芋圓', placeId: 'p-jiufen' },
            { time: '19:00', title: '阿妹茶樓泡茶看山城夜景', placeId: 'p-jiufen' },
          ],
        },
        {
          id: 'tr-2',
          title: '國慶連假 · 台南慢活吃貨巡禮',
          startDate: '2026-10-10',
          endDate: '2026-10-11',
          mood: '☀️ 陽光滿滿超滿足',
          summary: '專程搭高鐵南下吃美食！住在老宅民宿，白天穿梭巷弄吃小吃，晚上逛神農街挑明信片寄給彼此。',
          coverUrl: imgTainan,
          stops: [
            { time: 'Day 1 11:00', title: '國華街牛肉湯＆富盛號碗粿', placeId: 'p-tainan' },
            { time: 'Day 1 19:30', title: '神農街散步拍照', placeId: 'p-tainan' },
          ],
        },
      ],
      todos: [
        {
          id: 'td-1',
          title: '去阿里山搭小火車看日出',
          category: '旅行',
          targetDate: '2027-01-01',
          placeId: 'p-alishan',
          notes: ['提前兩週搶阿里山小火車票', '訂奮起湖老街附近民宿', '帶暖暖包與防風外套'],
          done: false,
        },
        {
          id: 'td-2',
          title: '一起做手作銀戒紀念日禮物',
          category: '體驗',
          targetDate: '2027-05-20',
          placeId: '',
          notes: ['預約金工體驗課程', '想好戒指內側要刻的字'],
          done: false,
        },
        {
          id: 'td-3',
          title: '淡水漁人碼頭看一次完整夕陽',
          category: '約會',
          targetDate: '2026-07-04',
          placeId: 'p-tamsui',
          notes: ['查好當天日落時間', '帶底片相機'],
          done: true,
        },
      ],
    };
  }

  global.CoupleSampleData = {
    createSampleData,
  };
})(window);
