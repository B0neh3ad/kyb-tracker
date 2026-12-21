"use client";
import { useState } from "react";
import { Lock, Check, ChartNoAxesColumn } from "lucide-react";
import { api, Choice, useData, useApp, Top, Data } from "./ui";
import { tabs, stamp } from "../lib/trip";
function Suggestions() {
  const { page, arg, run, go, back, toast } = useApp(),
    [category, set] = useState("기능 제안"),
    [filter, select] = useState("전체");
  const detail = page === "건의 내용",
    list = page === "받은 건의";
  const data = useData(list ? "inbox" : detail ? "read" : "", { id: arg.id });
  if (!list && !detail)
    return (
      <form
        className="stack pad scroll"
        onSubmit={(e) => {
          e.preventDefault();
          const body = new FormData(e.currentTarget).get("body");
          run(async () => {
            await api("suggest", { category, body });
            back();
            toast("관리자에게 보냈습니다");
          });
        }}
      >
        <Choice
          options={["오류 신고", "기능 제안", "기타"]}
          value={category}
          set={set}
        />
        <textarea
          className="h-60"
          placeholder="내용 입력"
          name="body"
          required
          maxLength={2000}
        />
        <button className="primary mt-auto">보내기</button>
      </form>
    );
  if (detail)
    return (
      <div className="stack pad scroll">
        <div className="row justify-between">
          <span className="chip green">{data.category}</span>
          <small>{data.at && stamp(data.at)}</small>
        </div>
        <p className="box">{data.body}</p>
        <button
          disabled={!!data.checked}
          className="primary mt-auto"
          onClick={() =>
            run(async () => {
              await api("resolve", { id: arg.id });
              back();
            })
          }
        >
          <Check />
          확인 완료
        </button>
      </div>
    );
  const items =
    data.items?.filter(
      (i: Data) =>
        filter === "전체" || !!i.checked === (filter === "확인 완료"),
    ) || [];
  return (
    <div className="scroll pad stack">
      <div className="row justify-between">
        <h2>받은 건의 {items.length}</h2>
        <Lock size={16} />
      </div>
      <Choice
        options={["전체", "미확인", "확인 완료"]}
        value={filter}
        set={select}
      />
      {items.map((i: Data) => (
        <button
          key={i.id}
          className="block w-full text-left border-b pb-4"
          onClick={() => go("건의 내용", { id: i.id })}
        >
          <span className="row">
            <small>{i.category}</small>
            {!i.checked && <small className="chip green">새 글</small>}
            <small className="ml-auto">{stamp(i.at)}</small>
          </span>
          <span className="block truncate mt-2">{i.body}</span>
        </button>
      ))}
    </div>
  );
}
function Stats() {
  const { page } = useApp(),
    [period, set] = useState("오늘"),
    [offset, move] = useState(0),
    [tab, filter] = useState("");
  const d = useData("stats", {
    days: period === "오늘" ? 1 : period === "최근 7일" ? 7 : 0,
    offset,
    tab,
  });
  const hours = Array.from({ length: 24 }, (_, i) =>
    Number(d.hours?.find((h: Data) => h.hour === i)?.n || 0),
  );
  const s = d.summary || {};
  return (
    <div className="stack scroll pad">
      <Choice
        options={["오늘", "최근 7일", "전체 여정"]}
        value={period}
        set={(v) => {
          set(v);
          move(0);
        }}
      />
      {page === "방문 통계" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["방문자", s.visitors],
              ["페이지 조회", s.hits],
              ["응원 한마디", s.cheers],
              ["새 댓글", s.comments],
            ].map(([label, n]) => (
              <div className="box" key={label}>
                <small>{label}</small>
                <h2>{Number(n || 0).toLocaleString()}</h2>
              </div>
            ))}
          </div>
          <h3>시간대별 조회</h3>
          <div className="bars">
            {hours.map((n, i) => (
              <div
                key={i}
                title={i + "시 " + n + "회"}
                style={{ height: (n / Math.max(1, ...hours)) * 100 + "%" }}
              >
                <small>{i % 3 === 0 ? i + "시" : ""}</small>
              </div>
            ))}
          </div>
          <h3>탭별 조회</h3>
          {tabs.map((tab) => {
            const n = Number(d.tabs?.find((t: Data) => t.tab === tab)?.n || 0);
            return (
              <div key={tab} className="row">
                <b className="w-14">{tab}</b>
                <div className="grow">
                  <div
                    className="on rounded-full h-2"
                    style={{
                      width: (n / Math.max(1, s.hits || 0)) * 100 + "%",
                    }}
                  />
                </div>
                {n}
              </div>
            );
          })}
        </>
      ) : (
        <>
          <select
            aria-label="탭 필터"
            value={tab}
            onChange={(e) => {
              filter(e.target.value);
              move(0);
            }}
          >
            <option value="">전체</option>
            {tabs.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {d.items?.map((i: Data, j: number) => (
            <div className="row border-b pb-3" key={j}>
              <ChartNoAxesColumn />
              {i.tab}
              <small className="ml-auto">
                {i.device}　{stamp(i.at)}
              </small>
            </div>
          ))}
          <div className="row justify-center">
            {offset > 0 && (
              <button onClick={() => move(offset - 20)}>이전</button>
            )}
            {d.items?.length === 20 && (
              <button onClick={() => move(offset + 20)}>다음 기록 보기</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
export function Operations() {
  const { page } = useApp();
  return (
    <>
      <Top title={page} />
      {["방문 통계", "접속 기록"].includes(page) ? <Stats /> : <Suggestions />}
    </>
  );
}
