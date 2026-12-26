import type { Geo } from "../../lib/trip";

export type Sight = Geo & {
  name: string;
  // Why it is worth a look.
  story: string;
  // Something to do there. These words in a post of the walker tick it off.
  quest?: string;
  // What the sign in the map says where there is no quest.
  note?: string;
  // What to build there. Without it, something else already stands nearby.
  model?: "bun" | "church" | "mug" | "pagoda" | "racks" | "ranch" | "signpost";
  // Where the model stands. Without it, as close as there is room.
  stands?: Geo;
  // How high the name floats above the ground.
  lift?: number;
  // Also named while the whole map is in view.
  main?: true;
};

// In walking order. Every story was checked against at least one source.
export const sights: Sight[] = [
  {
    name: "서울대",
    note: "여기서 출발",
    story: "여기서 출발했어요.",
    lng: 126.948,
    lat: 37.4663,
    main: true,
  },
  {
    name: "양서면 신원리",
    note: "여운형이 태어난 동네",
    story: "독립운동가 여운형이 태어난 동네예요.",
    lng: 127.385,
    lat: 37.541,
    lift: 3.8,
    main: true,
  },
  {
    name: "청운면 용두리",
    note: "용머리라는 뜻",
    story: "용두리는 용의 머리라는 뜻이에요.",
    lng: 127.742,
    lat: 37.566,
    lift: 9,
    main: true,
  },
  {
    name: "풍수원성당",
    story: "강원도에 처음 생긴 성당이에요. 한국인 신부가 벽돌로 지었어요.",
    lng: 127.8186,
    lat: 37.5292,
    quest: "성당 앞에서 사진 찍기",
    model: "church",
    lift: 4.7,
  },
  {
    name: "횡성",
    story: "횡성에는 사람보다 소가 많아요.",
    lng: 127.99,
    lat: 37.49,
    quest: "한우 사진 찍기",
    model: "signpost",
    lift: 3.1,
    main: true,
  },
  {
    name: "안흥찐빵",
    story:
      "국도를 지나던 길손에게 팔던 찐빵이에요. 새말 가는 길가에도 파는 집이 있어요.",
    lng: 128.0744,
    lat: 37.4504,
    quest: "찐빵 먹고 가기",
    model: "bun",
    lift: 3.4,
    main: true,
  },
  {
    name: "네덜란드군 참전비",
    story: "한국전쟁 때 횡성에서 싸우다 숨진 네덜란드군을 기리는 곳이에요.",
    lng: 128.0759,
    lat: 37.4481,
    quest: "참전비에서 묵념하기",
    model: "signpost",
    // Not next to the giant buns.
    stands: { lng: 128.084, lat: 37.477 },
    lift: 3.1,
  },
  {
    name: "민족사관고",
    note: "한복이 교복인 학교",
    story: "학생들이 한복을 교복으로 입는 학교예요.",
    lng: 128.1434,
    lat: 37.4594,
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "휘닉스 평창",
    note: "2018 올림픽 스노보드 경기장",
    story: "2018년 겨울올림픽 때 스노보드 경기가 열린 스키장이에요.",
    lng: 128.3164,
    lat: 37.5787,
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "봉평",
    story: "이효석의 고향이고 소설 '메밀꽃 필 무렵'의 배경이에요.",
    lng: 128.375,
    lat: 37.625,
    quest: "메밀전병 먹기",
    lift: 2.8,
    main: true,
  },
  {
    name: "진부",
    story: "해마다 겨울이면 오대천에서 송어축제가 열려요.",
    lng: 128.5525,
    lat: 37.6313,
    quest: "송어 맛보기",
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "월정사",
    note: "고려 때 쌓은 구층탑",
    story: "고려 때 쌓은 구층석탑이 있어요. 길에서 7km쯤 들어가야 해요.",
    lng: 128.592,
    lat: 37.7316,
    model: "pagoda",
    lift: 4.8,
  },
  {
    name: "횡계 황태덕장",
    story: "겨울 내내 명태를 얼렸다 녹이며 황태로 말리는 동네예요.",
    lng: 128.7115,
    lat: 37.7038,
    quest: "황태해장국 먹기",
    model: "racks",
    lift: 2.5,
  },
  {
    name: "평창올림픽플라자",
    note: "2018 올림픽 개회식 장소",
    story: "2018년 겨울올림픽 개회식이 열린 곳이에요.",
    lng: 128.7068,
    lat: 37.6711,
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "대관령 양떼목장",
    note: "겨울엔 축사에서 건초 주기",
    story: "겨울에는 양들이 축사에서 지내요. 건초를 먹여 볼 수 있어요.",
    lng: 128.7533,
    lat: 37.6895,
    model: "ranch",
    lift: 2.4,
  },
  {
    name: "대관령",
    story: "강릉으로 내려가는 날 아침에 여기서 일출을 봐요.",
    lng: 128.7577,
    lat: 37.6847,
    quest: "일출 사진 찍기",
    model: "signpost",
    lift: 3.1,
    main: true,
  },
  {
    name: "신사임당 시비",
    story: "신사임당이 고개를 넘다 친정을 돌아보며 지은 시가 새겨져 있어요.",
    lng: 128.7642,
    lat: 37.6925,
    quest: "시 한 줄 짓기",
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "강릉 임영관 삼문",
    note: "국보가 된 대문",
    story: "나라 손님이 묵던 강릉 객사의 대문이에요. 국보예요.",
    lng: 128.8922,
    lat: 37.7533,
    model: "signpost",
    lift: 3.1,
  },
  {
    name: "안목해변",
    story: "도착이에요! 자판기 커피에서 시작된 커피거리가 있어요.",
    lng: 128.9454,
    lat: 37.7736,
    quest: "커피 마시며 바다 보기",
    model: "mug",
    // Afloat, next to the lighthouses.
    stands: { lng: 128.9514, lat: 37.806 },
    lift: 3.8,
    main: true,
  },
];

const plain = (text: string) => text.replace(/\s/g, "");
// The post that ticks off the quest of a sight.
export function proofOf<T extends { text: string }>(
  { quest }: Sight,
  posts: T[],
) {
  return quest
    ? posts.find(({ text }) => plain(text).includes(plain(quest)))
    : undefined;
}
// How many quests are done, out of all.
export function score(posts: { text: string }[]) {
  const quests = sights.filter((s) => s.quest);
  const done = quests.filter((s) => proofOf(s, posts));
  return `${done.length}/${quests.length}`;
}
