"use client";
import { useState } from "react";
import {
  HandHeart,
  Plus,
  Copy,
  Trophy,
  ChevronRight,
  Settings,
  Lock,
  Check,
  Send,
  Pencil,
} from "lucide-react";
import {
  useApp,
  api,
  useData,
  Data,
  Avatar,
  Name,
  Top,
  Line,
  Choice,
  money,
} from "./ui";
import { stamp } from "../lib/trip";
import { Feed } from "./social";
import { verifyKey } from "./account";
const status: Data = {
  approved: "승인 완료",
  pending: "검토 대기",
  revise: "수정 요청",
};
const modes: Data = {
  named: "닉네임",
  anonymous: "익명",
  private: "금액 비공개",
};
function Badge({ item }: { item: Data }) {
  return (
    <span
      className={
        "chip " + (item.status === "approved" ? "green" : "peach danger")
      }
    >
      {status[item.status]}
    </span>
  );
}
function PendingList() {
  const { pending, go } = useApp();
  const { items } = useData("reviews", {
    pendingOnly: true,
    count: pending.count,
    latest: pending.latest,
  });
  return (
    <section className="pending-list">
      <button onClick={() => go("후원 관리")}>
        <b>검토 대기 {pending.count}건</b>
        <span className="ml-auto">전체 보기</span>
        <ChevronRight size={15} />
      </button>
      {items?.map((r: Data) => (
        <button key={r.id} onClick={() => go("후원 검토", r)}>
          <span className="truncate">
            {r.sender || r.nickname || r.guest_name || "비회원"}
          </span>
          <b className="ml-auto">{money(r.amount)}</b>
          <ChevronRight size={15} />
        </button>
      ))}
    </section>
  );
}
function Dashboard() {
  const { go, me, toast, run, arg, admin, pending, donationIntake } = useApp();
  const data = useData("support"),
    a = data.account;
  const [activeSection, set] = useState(arg.section || "순위");
  const section = donationIntake ? activeSection : "순위";
  return (
    <>
      <div className="scroll pb-20">
        <div className="pad stack">
          <div className="row justify-between">
            <h2>후원</h2>
            <button
              onClick={() =>
                me ? go("내 프로필", { tab: "후원" }) : go("비회원 후원 내역")
              }
            >
              <HandHeart size={17} />내 후원
            </button>
          </div>
          {admin && pending.count > 0 && <PendingList />}
          {donationIntake &&
            section === "순위" &&
            (a ? (
              <div className="box green">
                <button
                  className="account-copy"
                  aria-label="계좌 복사"
                  onClick={() =>
                    run(async () => {
                      await navigator.clipboard.writeText(a.number);
                      toast("계좌번호를 복사했습니다");
                    })
                  }
                >
                  <span>
                    {a.bank.replace(/은행$/, "")} {a.number}
                  </span>
                  <Copy size={18} />
                </button>
                <p className="text-sm mt-1">예금주명 : {a.holder}</p>
              </div>
            ) : (
              data.items && (
                <div className="box">
                  <h3>후원 계좌를 준비하고 있어요</h3>
                  <p className="text-sm">
                    {admin
                      ? "입금 계좌를 등록하면 누구나 직접 이체하고 입금 확인을 요청할 수 있어요."
                      : "입금 계좌가 공개되면 이곳에서 계좌를 복사하고 후원을 등록할 수 있어요."}
                  </p>
                  {admin && (
                    <button
                      className="primary mt-3"
                      onClick={() => go("계좌와 후원 내역")}
                    >
                      <Plus size={17} />
                      입금 계좌 등록
                    </button>
                  )}
                </div>
              )
            ))}
          <div className="row justify-between">
            {section === "순위" && (
              <div className="row flex-wrap">
                <h3>후원 순위</h3>
                <b className="chip peach">
                  총{" "}
                  {money(
                    data.items?.reduce(
                      (n: number, i: Data) => n + Number(i.total),
                      0,
                    ),
                  )}
                </b>
              </div>
            )}
            {donationIntake &&
              (section === "순위" ? (
                <button
                  className="min-h-9 gap-1 text-sm"
                  onClick={() => set("후원글")}
                >
                  후원글 <ChevronRight size={15} />
                </button>
              ) : (
                <Choice
                  value={section}
                  set={set}
                  options={["순위", "후원글"]}
                />
              ))}
          </div>
          {section === "순위" && (
            <div>
              {data.items?.map((i: Data, j: number) => (
                <div
                  className={"line row " + (i.mine ? "box green" : "")}
                  key={j}
                >
                  <b className={"medal place" + i.rank}>{i.rank}</b>
                  <span className="truncate">{i.nickname}</span>
                  {i.mine && <b className="self">나</b>}
                  <b className="ml-auto shrink-0">{money(i.total)}</b>
                </div>
              ))}
              {!data.items?.length && (
                <div className="empty">아직 승인된 후원이 없어요</div>
              )}
            </div>
          )}
        </div>
        {section === "후원글" && <Feed kind="thanks" />}
      </div>
      {donationIntake && a && (
        <button
          className="donation-add"
          aria-label="후원 등록하기"
          title="후원 등록하기"
          onClick={() => go("후원 등록", { account: a.id })}
        >
          <Plus size={28} aria-hidden="true" />
        </button>
      )}
    </>
  );
}
function GuestRequests() {
  const data = useData("guestRequests");
  return (
    <>
      <Top title="비회원 후원 내역" />
      <div className="scroll">
        <div className="pad">
          <small>
            이 브라우저에 쿠키가 남아 있는 동안 신청 내역을 확인할 수 있어요.
          </small>
        </div>
        <Mine data={data} rank={false} />
        {data.items?.length === 0 && (
          <div className="empty">아직 신청한 후원이 없어요</div>
        )}
      </div>
    </>
  );
}
export function Mine({ data, rank }: { data: Data; rank: boolean }) {
  const { go, home, me, donationIntake } = useApp();
  const account = useData(donationIntake ? "support" : "").account;
  if (rank)
    return (
      <div className="pad stack">
        <div className="box text-center">
          <Trophy className="mx-auto my-3" />내 후원 순위
          {data.ranks?.map((r: Data) => (
            <div key={r.mode}>
              <h2>{r.rank}위</h2>
              {modes[r.mode]}　{money(r.total)}
            </div>
          ))}
          {!data.ranks?.length && <p>—</p>}
        </div>
        {data.history?.map((i: Data, j: number) => (
          <div key={j} className="row border-b pb-3">
            <small>
              {stamp(i.at)}　{modes[i.mode]}
            </small>
            <b className="ml-auto">{i.rank ? i.rank + "위" : "순위 제외"}</b>
          </div>
        ))}
        <button onClick={() => home("후원")}>
          전체 순위 <ChevronRight />
        </button>
      </div>
    );
  return (
    <div className="pad">
      <div className="row justify-between mb-4">
        <b>내 후원 내역</b>
        {account && me && (
          <button onClick={() => go("후원 등록", { account: account.id })}>
            <Plus size={15} />
            후원 등록
          </button>
        )}
      </div>
      {data.items?.map((i: Data) => (
        <div className="py-4 border-b" key={i.id}>
          <div className="row justify-between">
            <h3>{money(i.amount)}</h3>
            <Badge item={i} />
          </div>
          <small>
            {stamp(i.at)}　{modes[i.mode]}
          </small>
          {i.map_message && <p className="donation-note">{i.map_message}</p>}
          {i.deposit ? (
            <button
              className="mt-3"
              onClick={() =>
                go("후원글 쓰기", {
                  id: i.deposit,
                  body: i.body,
                  published: i.published,
                })
              }
            >
              <Pencil size={15} />
              <span className="truncate max-w-60">
                {i.body || "후원글 쓰기"}
              </span>
            </button>
          ) : (
            i.status !== "approved" && (
              <button
                className="box peach w-full mt-3 text-left"
                onClick={() => go("내 후원 내역", i)}
              >
                {i.reason ||
                  (donationIntake ? "수정 또는 신청 취소" : "신청 내역 보기")}
              </button>
            )
          )}
        </div>
      ))}
    </div>
  );
}
function RequestForm({ manual }: { manual: boolean }) {
  const { me, arg, go, run, back, home, toast } = useApp();
  const account = useData(manual ? "support" : "").account;
  const [id] = useState(() => arg.id || crypto.randomUUID());
  const [mode, set] = useState(arg.mode || (me?.named ? "named" : "anonymous"));
  const pending = useData(manual ? "reviews" : "").items?.filter(
    (r: Data) => r.status === "pending",
  );
  return (
    <>
      {manual && (
        <div className="behind" inert>
          <h2 className="pad">후원 관리</h2>
          <div className="pad stack">
            <h3>입금 계좌</h3>
            <label>
              은행
              <input readOnly value={account?.bank || ""} />
            </label>
            <label>
              예금주
              <input readOnly value={account?.holder || ""} />
            </label>
          </div>
        </div>
      )}
      <div className={manual ? "comment-layer manual" : "screen"}>
        <Top title={manual ? "후원 내역 추가" : "후원 등록"} />
        <form
          className="pad scroll stack"
          onSubmit={(e) => {
            e.preventDefault();
            const values = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api(manual ? "manual" : "request", {
                ...values,
                id,
                version: arg.version,
                guest: !me,
                account: arg.account,
                mode,
                amount: Number(values.amount),
                consent: true,
                confirmed: true,
              });
              if (manual || arg.id) back();
              else {
                home("후원");
                if (me) go("내 프로필", { tab: "후원" });
                else go("비회원 후원 내역");
              }
              toast(manual ? "입금을 기록했습니다" : "검토를 요청했습니다");
            });
          }}
        >
          {manual ? (
            <>
              <label>
                후원자명
                <input required name="donor" maxLength={100} />
              </label>
              {!!pending?.length && (
                <label>
                  후원 신청 연결
                  <select
                    value=""
                    onChange={(e) => {
                      const item = pending.find(
                        (r: Data) => r.id === e.target.value,
                      );
                      if (item) go("후원 검토", item);
                    }}
                  >
                    <option value="">확인 요청 선택</option>
                    {pending?.map((r: Data) => (
                      <option key={r.id} value={r.id}>
                        {r.sender}　{money(r.amount)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            <div className="box green">
              <div className="row mb-2">
                <Avatar u={me} size={30} />
                <Name u={me} />
              </div>
              <small>
                계좌로 이체한 뒤 실제 입금자명과 금액을 입력해 주세요. 관리자가
                입금을 확인하면 후원이 반영됩니다.
              </small>
            </div>
          )}
          <label>
            보낸 이름
            <input required name="sender" maxLength={40} />
          </label>
          <label>
            보낸 금액 (원)
            <input
              required
              type="number"
              inputMode="numeric"
              min={1}
              max={999999999}
              name="amount"
              defaultValue={arg.amount}
            />
          </label>
          <label>
            순위에 표시할 이름
            <select value={mode} onChange={(e) => set(e.target.value)}>
              {Object.keys(modes).map((m) => (
                <option key={m} value={m}>
                  {modes[m]}
                </option>
              ))}
            </select>
          </label>
          {!me && mode === "named" && (
            <label>
              공개 닉네임
              <input
                name="guest_name"
                required
                maxLength={20}
                defaultValue={arg.guest_name}
                placeholder="순위에 표시할 닉네임"
              />
            </label>
          )}
          {!manual && (
            <label>
              지도에 띄울 응원 한마디{" "}
              <span className="font-normal text-gray-500">(선택)</span>
              <input
                name="map_message"
                defaultValue={arg.map_message || ""}
                maxLength={60}
                placeholder="강릉까지 힘내세요! 🐢"
              />
            </label>
          )}
          <small>
            {mode === "named"
              ? "지도에 공개 이름과 금액이 표시돼요."
              : mode === "anonymous"
                ? "지도에 익명으로 금액이 표시돼요."
                : "지도에 익명으로 표시되고 금액은 숨겨져요."}
            {!manual && " 응원 한마디를 비워도 후원은 표시돼요."}
          </small>
          <small className="row">
            <Lock size={15} />
            입금자명은 관리자만 확인합니다.
          </small>
          <label className="row">
            <input type="checkbox" required />
            {manual
              ? "실입금과 후원자의 공개 동의를 확인했습니다."
              : "송금을 완료했고 선택한 범위로 공개하는 데 동의합니다."}
          </label>
          <button disabled={!arg.account} className="primary mt-auto">
            <Send />
            {manual ? "입금 기록" : "후원 등록"}
          </button>
        </form>
      </div>
    </>
  );
}
function Review() {
  const { go, pending, donationIntake } = useApp(),
    [filter, set] = useState("검토 대기");
  const all =
      useData("reviews", { count: pending.count, latest: pending.latest })
        .items || [],
    account = useData(donationIntake ? "support" : "").account;
  const items = all.filter((r: Data) => status[r.status] === filter);
  return (
    <>
      <Top
        title="후원 관리"
        right={
          <button
            aria-label={donationIntake ? "계좌와 후원 내역" : "후원 내역"}
            onClick={() => go("계좌와 후원 내역")}
          >
            <Settings />
          </button>
        }
      />
      <div className="pad scroll stack">
        <div className="row">
          <h2>{filter}</h2>
          <span className="chip peach">{items.length}건</span>
          {donationIntake && (
            <button
              className="ml-auto"
              onClick={() =>
                account
                  ? go("후원 내역 추가", { account: account.id })
                  : go("계좌와 후원 내역")
              }
            >
              <Plus size={15} />
              직접 추가
            </button>
          )}
        </div>
        <Choice
          options={["검토 대기", "승인 완료", "수정 요청"]}
          value={filter}
          set={set}
        />
        {items.map((r: Data) => (
          <Line key={r.id} onClick={() => go("후원 검토", r)}>
            <Avatar u={r} />
            <Name u={r} />
            <small>{stamp(r.at)}</small>
            <b className="ml-auto">{money(r.amount)}</b>
          </Line>
        ))}
      </div>
    </>
  );
}
function Detail({ admin }: { admin: boolean }) {
  const { arg: i, run, go, back, toast, me, donationIntake } = useApp(),
    [link, set] = useState("");
  const candidates =
    useData(admin ? "ledger" : "").items?.filter(
      (d: Data) =>
        !d.request && d.amount === i.amount && d.account === i.account,
    ) || [];
  const action = (a: string, extra: Data = {}) =>
    run(async () => {
      await api(a, { id: i.id, version: i.version, guest: !me, ...extra });
      back();
      toast("처리했습니다");
    });
  return (
    <>
      <Top title={admin ? "후원 검토" : "내 후원 내역"} />
      <form
        className="scroll stack pad"
        onSubmit={(e) => {
          e.preventDefault();
          action("approve", { link, confirmed: true });
        }}
      >
        <div className="row">
          {admin && (
            <>
              <Avatar u={i} />
              <Name u={i} />
            </>
          )}
          <small>{stamp(i.at)}</small>
          <span className="ml-auto">
            <Badge item={i} />
          </span>
        </div>
        <div className="box green">
          보낸 금액<h2>{money(i.amount)}</h2>
          {admin && <p>보낸 이름　{i.sender || "보관 기간 만료"}</p>}
          <p>공개 이름　{i.guest_name || modes[i.mode]}</p>
        </div>
        {i.map_message && (
          <div className="box">
            <small>지도에 띄울 응원</small>
            <p>{i.map_message}</p>
          </div>
        )}
        {i.reason && <div className="box peach">{i.reason}</div>}
        {admin ? (
          i.status === "pending" && (
            <>
              {!!candidates.length && (
                <label>
                  같은 금액으로 직접 등록한 입금이 있어요
                  <select value={link} onChange={(e) => set(e.target.value)}>
                    <option value="">별도 입금으로 승인</option>
                    {candidates.map((d: Data) => (
                      <option key={d.id} value={d.id}>
                        기존 입금에 연결　{d.sender || d.donor} {stamp(d.at)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="primary mt-auto">
                <Check />
                승인
              </button>
              {donationIntake && (
                <button
                  type="button"
                  className="soft"
                  onClick={() => {
                    const reason = prompt("수정 사유");
                    if (reason) action("revise", { reason });
                  }}
                >
                  수정 요청
                </button>
              )}
            </>
          )
        ) : (
          <>
            {donationIntake && (
              <button
                type="button"
                className="primary mt-auto"
                onClick={() => go("후원 등록", i, true)}
              >
                수정 후 다시 요청
              </button>
            )}
            <button
              type="button"
              onClick={() => confirm("취소하시겠어요?") && action("cancel")}
            >
              신청 취소
            </button>
          </>
        )}
      </form>
    </>
  );
}
function Bank() {
  const { go, refresh, run, toast, donationIntake } = useApp();
  const a = useData(donationIntake ? "support" : "").account,
    ledger = useData("ledger").items || [];
  return (
    <>
      <Top title="후원 관리" />
      <div className="pad scroll stack">
        {donationIntake && (
          <>
            <h3>입금 계좌</h3>
            <form
              key={a?.id}
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(new FormData(e.currentTarget));
                run(async () => {
                  await verifyKey();
                  await api("account", { ...v, consent: true });
                  await refresh();
                  toast("저장했습니다");
                });
              }}
            >
              <label>
                은행
                <input name="bank" defaultValue={a?.bank} required />
              </label>
              <label>
                예금주
                <input name="holder" defaultValue={a?.holder} required />
              </label>
              <label>
                계좌번호
                <input
                  type="password"
                  name="number"
                  defaultValue={a?.number}
                  required
                />
              </label>
              <label className="row">
                <input type="checkbox" required />
                예금주의 계좌 전체 공개 동의를 받았습니다.
              </label>
              <button className="primary">
                <Check />
                저장
              </button>
            </form>
          </>
        )}
        <div className="row justify-between">
          <h3>후원 내역 {ledger.length}건</h3>
          {a && (
            <button onClick={() => go("후원 내역 추가", { account: a.id })}>
              <Plus />
              직접 추가
            </button>
          )}
        </div>
        {ledger.map((d: Data) => (
          <Line
            key={d.id}
            onClick={() => {
              const reason = prompt("입금을 취소하려면 사유를 입력하세요");
              if (reason)
                run(async () => {
                  await api("void", { id: d.id, reason });
                  await refresh();
                });
            }}
          >
            <span className="truncate text-left grow">
              {d.nickname || d.donor || "비회원"}
              <small className="truncate">{stamp(d.at)}</small>
            </span>
            <b>{money(d.amount)}</b>
          </Line>
        ))}
      </div>
    </>
  );
}
export function Support() {
  const { page, donationIntake } = useApp();
  if (page === "후원") return <Dashboard />;
  if (page === "비회원 후원 내역") return <GuestRequests />;
  if (page === "후원 관리") return <Review />;
  if (page === "계좌와 후원 내역") return <Bank />;
  if (page === "후원 검토" || page === "내 후원 내역")
    return <Detail admin={page === "후원 검토"} />;
  if (donationIntake) return <RequestForm manual={page === "후원 내역 추가"} />;
  return (
    <>
      <Top title="후원" />
      <div className="empty">후원 접수가 종료됐어요.</div>
    </>
  );
}
