"use client";
import { useEffect, useState, useRef } from "react";
import {
  Heart,
  MessageCircle,
  MapPin,
  Ellipsis,
  Send,
  Smile,
  ChevronRight,
  ChevronDown,
  Share2,
  Plus,
  X,
  Upload,
  Copy,
} from "lucide-react";
import {
  useApp,
  api,
  Data,
  Avatar,
  Name,
  Top,
  Choice,
  Turtle,
  Switch,
  useData,
  photo,
} from "./ui";
import { stamp, day } from "../lib/trip";
import { useTrack } from "./map";
function mark(id: string) {
  localStorage.setItem("read:" + id, String(Date.now()));
  for (const k of Object.keys(localStorage))
    if (k.startsWith("read:") && Date.now() - Number(localStorage[k]) > day)
      localStorage.removeItem(k);
}
function Pin({ item }: { item: Data }) {
  const { home } = useApp();
  const { points } = useTrack(item.point);
  const p = points.at(-1);
  if (!p) return <small>공개된 위치가 없어요</small>;
  return (
    <button
      className="pinpop row"
      onClick={() => home("트래커", { pin: p.id })}
    >
      <Turtle />
      <span>
        <small>당시 용범이 위치</small>
        {p.lat.toFixed(3)}, {p.lng.toFixed(3)}　{stamp(p.at, true)}
      </span>
      <ChevronRight />
    </button>
  );
}
function Photos({ item }: { item: Data }) {
  const [idx, set] = useState(0);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) mark(item.id);
      },
      { threshold: 0.5 },
    );
    if (el.current) observer.observe(el.current);
    return () => observer.disconnect();
  }, [item.id]);
  return (
    <div ref={el} className="relative">
      <div
        className="photos"
        onScroll={(e) => {
          const n = e.currentTarget;
          set(Math.round(n.scrollLeft / n.clientWidth));
        }}
      >
        {item.photos.map((v: string) => (
          <img key={v} loading="lazy" src={"/media/" + v} alt="여정 사진" />
        ))}
      </div>
      {item.photos.length > 1 && (
        <>
          <span className="count">
            {idx + 1} / {item.photos.length}
          </span>
          <div className="dots">
            {item.photos.map((v: string, i: number) => (
              <i key={v} className={i === idx ? "on" : ""} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
function Entry({
  item: i,
  reply,
  onChange,
}: {
  item: Data;
  reply?: (v: Data) => void;
  onChange: () => void;
}) {
  const { go, run, admin, toast, home } = useApp(),
    [pin, set] = useState(false);
  const post = i.kind === "post";
  const comments = () => go(post ? "댓글" : "응원 한마디", { id: i.id });
  async function remove() {
    if (confirm("이 글을 숨기시겠어요?")) {
      await api("remove", { id: i.id });
      onChange();
    }
  }
  const actions = (
    <div className="row actions">
      <button
        aria-label="좋아요"
        aria-pressed={i.liked}
        onClick={() =>
          run(async () => {
            await api("like", { id: i.id, on: !i.liked });
            onChange();
          })
        }
      >
        <Heart fill={i.liked ? "#ff834d" : "none"} />
        {i.likes}
      </button>
      <button onClick={() => (reply ? reply(i) : comments())}>
        <MessageCircle />
        {post
          ? i.replies
          : i.kind === "comment" || i.kind === "reply"
            ? "답글 " + (i.replies || "달기")
            : "댓글 " + (i.replies || "달기")}
      </button>
      {!post && i.point && (
        <button aria-label="당시 위치" onClick={() => set(!pin)}>
          <MapPin />
        </button>
      )}
      {post && (
        <button
          className="ml-auto"
          aria-label="공유"
          onClick={() =>
            run(async () => {
              const url = location.origin + "/?post=" + i.id;
              if (navigator.share) await navigator.share({ url });
              else {
                await navigator.clipboard.writeText(url);
                toast("주소를 복사했습니다");
              }
            })
          }
        >
          <Share2 />
        </button>
      )}
    </div>
  );
  const head = (
    <div className="row">
      <Name u={i} />
      <small className="shrink-0">{stamp(i.at, !post)}</small>
      {(admin || i.mine) && (
        <button
          aria-label="글 숨김"
          className="more-action"
          onClick={() => run(remove)}
        >
          <Ellipsis size={17} />
        </button>
      )}
    </div>
  );
  if (post)
    return (
      <article className="post">
        <div className="row post-heading">
          <Avatar size={42} u={i} />
          <div className="min-w-0 grow">
            {head}
            {i.point && (
              <button
                className="text-xs gap-1 text-emerald-700"
                onClick={() => home("트래커", { pin: i.point })}
              >
                <MapPin size={14} />
                게시 당시 위치 <ChevronRight size={12} />
              </button>
            )}
          </div>
        </div>
        <Photos item={i} />
        <div className="post-body">
          {actions}
          <p>{i.body}</p>
          <button className="text-sm" onClick={comments}>
            댓글 {i.replies}개 모두 보기
          </button>
        </div>
      </article>
    );
  return (
    <article className="entry">
      <Avatar u={i} />
      <div className="grow min-w-0">
        {head}
        <p>
          {i.recipient && <strong>@{i.recipient} </strong>}
          {i.body}
        </p>
        {i.kind === "comment" && (
          <button
            className="source"
            onClick={() => go("글 보기", { id: i.parent })}
          >
            {i.thumb && <img src={"/media/" + i.thumb + "?thumb"} alt="" />}
            <span className="truncate">{i.excerpt}</span>
            <ChevronRight size={15} />
          </button>
        )}
        {actions}
        {pin && <Pin item={i} />}
      </div>
    </article>
  );
}
export function Feed({
  kind,
  id,
  mine = false,
  popular = false,
  grid = false,
  reply,
}: {
  kind: string;
  id?: string;
  mine?: boolean;
  popular?: boolean;
  grid?: boolean;
  reply?: (v: Data) => void;
}) {
  const { go, revision, now, toast } = useApp();
  const [items, set] = useState<Data[]>(),
    [more, next] = useState(false),
    [tick, update] = useState(0);
  const changed = () => update((v) => v + 1);
  async function load(cursor?: string) {
    const r = await api("feed", { kind, id, mine, popular, cursor });
    return r.items as Data[];
  }
  useEffect(() => {
    let live = true;
    load()
      .then((v) => {
        if (live) {
          set(v);
          next(v.length === 20);
        }
      })
      .catch((e) => toast(e.message));
    return () => {
      live = false;
    };
  }, [kind, id, mine, popular, revision, tick]);
  return (
    <div>
      {!items ? (
        <div className="empty">불러오는 중</div>
      ) : !items.length ? (
        <div className="empty">
          <Turtle size={44} />
          {id ? "첫 글을 남겨 보세요" : "아직 글이 없어요"}
        </div>
      ) : grid ? (
        <div className="gallery">
          {items.map((i) => (
            <button
              key={i.id}
              onClick={() => {
                mark(i.id);
                go("글 보기", { id: i.id });
              }}
            >
              {i.photos[0] ? (
                <img
                  loading="lazy"
                  src={"/media/" + i.photos[0] + "?thumb"}
                  alt="게시물"
                />
              ) : (
                <span>{i.body.slice(0, 32)}</span>
              )}
              {now - Date.parse(i.at) < day &&
                !localStorage.getItem("read:" + i.id) && <b>NEW</b>}
              {i.photos.length > 1 && <Copy size={16} />}
            </button>
          ))}
        </div>
      ) : (
        items.map((i) => (
          <Entry key={i.id} item={i} reply={reply} onChange={changed} />
        ))
      )}
      {more && (
        <button
          className="soft"
          onClick={async () => {
            try {
              const list = await load(items?.at(-1)?.id);
              set([...(items || []), ...list]);
              next(list.length === 20);
            } catch {
              toast("다시 시도해 주세요");
            }
          }}
        >
          더 보기
        </button>
      )}
    </div>
  );
}
function Composer({
  kind,
  id,
  reply,
  close,
}: {
  kind: string;
  id?: string;
  reply?: Data;
  close: () => void;
}) {
  const { me, go, toast, run, refresh } = useApp(),
    [name, set] = useState(localStorage.guest || ""),
    [body, text] = useState("");
  const { points } = useTrack(),
    p = points.at(-1);
  const label =
    kind === "cheer" ? "응원 한마디" : kind === "reply" ? "답글" : "댓글";
  return (
    <div className="shade" onClick={close}>
      <div className="sheet stack" onClick={(e) => e.stopPropagation()}>
        <div className="row justify-between">
          <h3>{label}</h3>
          <button aria-label="닫기" onClick={close}>
            <X />
          </button>
        </div>
        {p && (
          <div className="box row">
            <Turtle />
            <div>
              <small>용범이 위치</small>최근 공개 위치　{stamp(p.at)}
            </div>
          </div>
        )}
        <div className="row">
          <Avatar u={me} />
          {me ? (
            <Name u={me} />
          ) : (
            <>
              <input
                value={name}
                placeholder="이름"
                maxLength={20}
                onChange={(e) => set(e.target.value)}
              />
              <button className="chip" onClick={() => go("로그인")}>
                로그인
              </button>
            </>
          )}
        </div>
        {reply && <strong>{reply.nickname} 님에게 답글 쓰는 중</strong>}
        <label>
          {label} 메시지
          <textarea
            value={body}
            onChange={(e) => text(e.target.value)}
            maxLength={140}
          />
          <small className="text-right">{body.length} / 140</small>
        </label>
        <button
          className="primary"
          disabled={!body.trim() || (!me && !name.trim())}
          onClick={() =>
            run(async () => {
              await api("write", {
                kind,
                name,
                body,
                id,
                reply: reply?.id === id ? null : reply?.id,
              });
              if (!me) localStorage.guest = name;
              close();
              await refresh();
              toast("등록했습니다");
            })
          }
        >
          <Send />
          {label} 보내기
        </button>
      </div>
    </div>
  );
}
function Preview({ file }: { file: File }) {
  const [src, set] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="선택한 사진" /> : null;
}
function Writer({ thanks }: { thanks: boolean }) {
  const { arg, back, home, run, toast, me } = useApp(),
    [body, text] = useState(arg.body || ""),
    [files, set] = useState<File[]>([]),
    [enabled, toggle] = useState(thanks ? !!arg.published : true);
  const { points } = useTrack(),
    p = points.at(-1);
  return (
    <>
      <Top title={thanks ? "후원글 쓰기" : "새 게시물"} close />
      <div className="stack scroll pad">
        {thanks ? (
          <div className="row">
            <Avatar u={me} />
            <Name u={me} />
            <b className="chip green ml-auto">확인 완료</b>
          </div>
        ) : (
          <>
            <b>사진 {files.length}장</b>
            <div className="row overflow-x-auto">
              {files.map((f, i) => (
                <button
                  className="pick"
                  key={i}
                  aria-label="사진 삭제"
                  onClick={() => set(files.filter((_, j) => j !== i))}
                >
                  <Preview file={f} />
                  <span>{i + 1}</span>
                </button>
              ))}
              {files.length < 6 && (
                <label className="pick">
                  <Plus />
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) =>
                      set(
                        [...files, ...Array.from(e.target.files || [])].slice(
                          0,
                          6,
                        ),
                      )
                    }
                  />
                </label>
              )}
            </div>
          </>
        )}
        <label>
          {thanks ? "후원글" : "내용"}
          <textarea
            value={body}
            onChange={(e) => text(e.target.value)}
            maxLength={thanks ? 140 : 3000}
          />
          {thanks && <small>{body.length} / 140</small>}
        </label>
        <Switch
          label={thanks ? "후원글 공개" : "게시 위치"}
          value={enabled}
          set={toggle}
        />
        {p && (enabled || thanks) && (
          <div className="box row">
            <Turtle />
            용범이 위치　{stamp(p.at)}
          </div>
        )}
        <button
          disabled={!body.trim()}
          className="primary mt-auto"
          onClick={() =>
            run(async () => {
              const photos = [];
              for (const f of files) photos.push(await photo(f));
              await api("write", {
                kind: thanks ? "thanks" : "post",
                id: arg.id,
                body,
                photos,
                noPin: !enabled,
                published: enabled,
              });
              if (thanks) back();
              else home("게시물");
              toast("저장했습니다");
            })
          }
        >
          <Upload />
          {thanks ? "저장" : "게시하기"}
        </button>
      </div>
    </>
  );
}
export function Social() {
  const { page, arg, go, admin, back } = useApp(),
    [filter, set] = useState("전체"),
    [popular, sort] = useState(false),
    [writing, write] = useState(false),
    [reply, target] = useState<Data>();
  const posts = page === "게시물",
    feed = page === "응원",
    comments = page === "댓글",
    detail = page === "글 보기",
    thread = page === "응원 한마디";
  const parent = useData(detail || thread || comments ? "entry" : "", {
    id: arg.id,
  }).items?.[0];
  const answer = (i: Data) => {
    target(i);
    write(true);
  };
  if (page === "새 게시물" || page === "후원글 쓰기")
    return <Writer thanks={page === "후원글 쓰기"} />;
  return (
    <>
      {comments && parent && (
        <div className="behind" inert>
          <Entry item={parent} onChange={() => {}} />
        </div>
      )}
      <div className={comments ? "comment-layer" : "screen"}>
        {comments ? (
          <div className="row justify-between pad border-b">
            <h3>댓글 {parent?.replies}</h3>
            <button aria-label="뒤로" onClick={back}>
              <X />
            </button>
          </div>
        ) : (
          !posts && !feed && <Top title={page} />
        )}
        <div className="scroll">
          {posts && arg.grid && (
            <div className="row pad">
              <Avatar size={80} u={{ role: "owner" }} />
              <div>
                <Name u={{ nickname: "김용범", role: "owner" }} />
                <small>12.21 → 12.30</small>
              </div>
            </div>
          )}
          {posts && admin && (
            <button className="line px-5" onClick={() => go("새 게시물")}>
              <Plus />새 게시물
            </button>
          )}
          {feed && (
            <div className="pad feed-heading">
              <div className="row justify-between mb-3">
                <h2>응원</h2>
                <div className="sort-order">
                  <select
                    aria-label="응원 정렬"
                    value={popular ? "popular" : "latest"}
                    onChange={(e) => sort(e.target.value === "popular")}
                  >
                    <option value="latest">최신순</option>
                    <option value="popular">인기순</option>
                  </select>
                  <ChevronDown size={16} aria-hidden />
                </div>
              </div>
              <Choice
                options={["전체", "한마디", "댓글"]}
                value={filter}
                set={set}
              />
            </div>
          )}
          {posts || feed ? (
            <Feed
              kind={
                posts
                  ? "post"
                  : filter === "전체"
                    ? "all"
                    : filter === "댓글"
                      ? "comment"
                      : "cheer"
              }
              grid={!!arg.grid}
              popular={popular}
            />
          ) : (
            <>
              {parent && !comments && (
                <Entry
                  item={parent}
                  reply={thread ? answer : undefined}
                  onChange={back}
                />
              )}
              {!detail && (
                <>
                  {thread && <h3 className="pad">답글 {parent?.replies}</h3>}
                  <Feed
                    kind=""
                    id={arg.id}
                    reply={thread ? answer : undefined}
                  />
                </>
              )}
            </>
          )}
        </div>
        {!posts && !detail && (
          <button
            className="compose"
            onClick={() => {
              target(undefined);
              write(true);
            }}
          >
            <Smile />
            {feed ? "응원 한마디" : thread ? "답글" : "댓글"} 남기기
            <span>
              <Send size={18} />
            </span>
          </button>
        )}
      </div>
      {writing && (
        <Composer
          id={arg.id}
          kind={feed ? "cheer" : thread ? "reply" : "comment"}
          reply={reply}
          close={() => write(false)}
        />
      )}
    </>
  );
}
