"use client";
import {
  useEffect,
  useState,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  Heart,
  MessageCircle,
  MapPin,
  Ellipsis,
  Send,
  ChevronLeft,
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
  postPhoto,
} from "./ui";
import { stamp, day, dayIndex, start } from "../lib/trip";
import { planEnd } from "../lib/itinerary";
import { useTrack, usePlace } from "./map";
function mark(id: string) {
  localStorage.setItem("read:" + id, String(Date.now()));
  for (const k of Object.keys(localStorage))
    if (k.startsWith("read:") && Date.now() - Number(localStorage[k]) > day)
      localStorage.removeItem(k);
}
function Pin({ item }: { item: Data }) {
  const { home, now } = useApp();
  const { points } = useTrack(item.point);
  const p = points.at(-1);
  const place = usePlace(p);
  if (!p) return <small>공개된 위치가 없어요</small>;
  return (
    <button
      className="pinpop row"
      onClick={() => home("트래커", { pin: p.id })}
    >
      <Turtle />
      <span>
        <small>
          당시 용범이 위치 ·{" "}
          {stamp(p.at, dayIndex(Date.parse(p.at)) === dayIndex(now))}
        </small>
        <b>
          {place === undefined
            ? "지역 확인 중…"
            : place || "지도에서 위치 보기"}
        </b>
      </span>
      <ChevronRight />
    </button>
  );
}
// Only the display frame is capped. The stored image keeps its original shape.
function frameRatio(img: HTMLImageElement) {
  return Math.max(
    9 / 16,
    Math.min(16 / 9, img.naturalWidth / img.naturalHeight),
  );
}
function Photos({ item }: { item: Data }) {
  const [idx, set] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const el = useRef<HTMLDivElement>(null);
  const [seen, show] = useState(false);
  const [active, activate] = useState(false);
  // Start one full image at a time per visible post. A swipe changes which
  // unfilled slot is closest. Keep completed slides mounted for the way back.
  const photos: string[] = item.photos;
  const multiple = photos.length > 1;
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointer: number;
    x: number;
    left: number;
    start: number;
  } | null>(null);
  function slide(index: number) {
    const node = strip.current;
    if (!node) return;
    const target = Math.max(0, Math.min(photos.length - 1, index));
    node.scrollTo({
      left: target * node.clientWidth,
      behavior:
        document.documentElement.classList.contains("reduce") ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
  }
  function finishDrag(pointer: number, x?: number) {
    const node = strip.current;
    const from = drag.current;
    if (!node || !from || pointer !== from.pointer) return;
    drag.current = null;
    delete node.dataset.dragging;
    const delta = x === undefined ? 0 : from.x - x;
    slide(
      from.start +
        (Math.abs(delta) >= Math.min(48, node.clientWidth * 0.15)
          ? Math.sign(delta)
          : 0),
    );
  }
  const next = seen
    ? photos
        .map((id, i) => ({ id, distance: Math.abs(i - idx) }))
        .filter(({ id, distance }) => !ratios[id] && (active || !distance))
        .sort((a, b) => a.distance - b.distance)[0]?.id
    : undefined;
  // On a slow swipe, show the existing thumbnail until the original is ready.
  // Fast loads and the initial photo incur no extra request.
  const [preview, setPreview] = useState<{ id: string; ratio: number }>();
  const waiting = next && Object.keys(ratios).length ? next : undefined;
  useEffect(() => {
    if (!waiting) return;
    const image = new Image();
    const timer = setTimeout(() => {
      image.onload = () =>
        setPreview({ id: waiting, ratio: frameRatio(image) });
      image.src = "/media/" + waiting + "?thumb";
    }, 300);
    return () => {
      clearTimeout(timer);
      image.onload = null;
    };
  }, [waiting]);
  const thumbnail = preview?.id === next ? preview : undefined;
  function ratio(id: string) {
    return ratios[id] ?? (thumbnail?.id === id ? thumbnail.ratio : 4 / 3);
  }
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Finish the cover if a layout shift moves this post offscreen.
        if (entry.isIntersecting) {
          mark(item.id);
          show(true);
        }
        activate(entry.intersectionRatio >= 0.5);
      },
      // Crossing the viewport edge starts the cover even on narrow phones.
      { threshold: [0, 0.5] },
    );
    if (el.current) observer.observe(el.current);
    return () => observer.disconnect();
  }, [item.id]);
  return (
    <div
      ref={el}
      className="relative"
      role={multiple ? "group" : undefined}
      aria-label={multiple ? "게시물 사진" : undefined}
      onKeyDown={(e) => {
        if (
          !multiple ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
        )
          return;
        e.preventDefault();
        slide(idx + (e.key === "ArrowLeft" ? -1 : 1));
      }}
    >
      <div
        ref={strip}
        className="photos"
        tabIndex={multiple ? 0 : undefined}
        onPointerDown={(e) => {
          if (!multiple || e.pointerType !== "mouse" || e.button !== 0) return;
          const node = e.currentTarget;
          node.focus({ preventScroll: true });
          node.setPointerCapture(e.pointerId);
          drag.current = {
            pointer: e.pointerId,
            x: e.clientX,
            left: node.scrollLeft,
            start: idx,
          };
          node.dataset.dragging = "true";
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (from && from.pointer === e.pointerId)
            e.currentTarget.scrollLeft = from.left + from.x - e.clientX;
        }}
        onPointerUp={(e) => finishDrag(e.pointerId, e.clientX)}
        onLostPointerCapture={(e) => finishDrag(e.pointerId)}
        onPointerCancel={(e) => finishDrag(e.pointerId)}
        style={{ aspectRatio: ratio(photos[idx]) }}
        onScroll={(e) => {
          const n = e.currentTarget;
          if (n.clientWidth)
            set(
              Math.max(
                0,
                Math.min(
                  item.photos.length - 1,
                  Math.round(n.scrollLeft / n.clientWidth),
                ),
              ),
            );
        }}
      >
        {photos.map((v, i) => (
          <img
            key={v}
            draggable={multiple ? false : undefined}
            fetchPriority={i === idx ? "high" : "low"}
            src={ratios[v] || v === next ? "/media/" + v : undefined}
            alt="여정 사진"
            style={{
              aspectRatio: ratio(v),
              opacity: ratios[v] || thumbnail?.id === v ? undefined : 0,
              background:
                thumbnail?.id === v
                  ? `center / cover url("/media/${v}?thumb")`
                  : undefined,
            }}
            onError={() => setRatios((prev) => ({ ...prev, [v]: 4 / 3 }))}
            onLoad={(event) => {
              const ratio = frameRatio(event.currentTarget);
              setRatios((prev) => ({ ...prev, [v]: ratio }));
            }}
          />
        ))}
      </div>
      {multiple && (
        <>
          <button
            type="button"
            aria-label="이전 사진"
            className="photo-arrow previous"
            disabled={idx === 0}
            onClick={() => slide(idx - 1)}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            aria-label="다음 사진"
            className="photo-arrow next"
            disabled={idx === photos.length - 1}
            onClick={() => slide(idx + 1)}
          >
            <ChevronRight size={22} />
          </button>
          <span className="count" aria-live="polite">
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
type Discussion = {
  active?: string;
  select: Dispatch<SetStateAction<string | undefined>>;
  name: string;
  setName: (name: string) => void;
};

export function useDiscussion(): Discussion {
  const [active, select] = useState<string>();
  const [name, setName] = useState(() => localStorage.guest || "");
  return { active, select, name, setName };
}

function Entry({
  item: i,
  reply,
  onChange,
}: {
  item: Data;
  reply?: Discussion;
  onChange: () => void;
}) {
  const { go, run, admin, toast, home, page, now } = useApp(),
    [pin, set] = useState(false),
    [expanded, expand] = useState(false);
  const draft = useState("");
  const editing = reply?.active === i.id;
  const select = reply?.select;
  // Return the composer to the bottom if a filter or collapsed thread removes its target.
  useEffect(() => {
    if (!select) return;
    return () => select((active) => (active === i.id ? undefined : active));
  }, [select, i.id]);
  const post = i.kind === "post";
  const compact = page === "응원" || page === "댓글";
  const nested =
    reply && (compact || page === "내 프로필") && i.kind !== "reply";
  const actionLabel =
    i.kind === "comment" || i.kind === "reply" ? "답글" : "댓글";
  const comments = () => go(post ? "댓글" : "응원 한마디", { id: i.id });
  async function remove() {
    if (confirm("이 글을 숨기시겠어요?")) {
      await api("remove", { id: i.id });
      onChange();
    }
  }
  const like = (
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
  );
  const actions = (
    <div className="row actions">
      {!compact && like}
      <button
        aria-label={
          post
            ? `댓글 ${i.replies}개 보기`
            : compact
              ? actionLabel + " 달기"
              : undefined
        }
        aria-expanded={reply ? editing : undefined}
        onClick={() => {
          if (!reply) return comments();
          if (nested && !editing) expand(true);
          reply.select(editing ? undefined : i.id);
        }}
      >
        <MessageCircle />
        {!compact &&
          (post
            ? i.replies
            : actionLabel + " " + (reply ? "달기" : i.replies || "달기"))}
      </button>
      {compact && like}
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
  const source = i.kind === "comment" &&
    page !== "댓글" &&
    page !== "응원 한마디" && (
      <button
        className="source"
        aria-label={"원본 게시글 보기 " + i.excerpt}
        onClick={() => {
          mark(i.parent);
          go("글 보기", { id: i.parent });
        }}
      >
        {i.thumb && <img src={"/media/" + i.thumb + "?thumb"} alt="" />}
        <span className="truncate">{i.excerpt}</span>
        <ChevronRight size={15} />
      </button>
    );
  const head = (
    <div className="row">
      <Name u={i} />
      <small className="shrink-0">
        {stamp(i.at, !post && dayIndex(Date.parse(i.at)) === dayIndex(now))}
      </small>
      {compact && source}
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
        {i.photos.length > 0 && <Photos item={i} />}
        <div className="post-body">
          {actions}
          <p>{i.body}</p>
        </div>
      </article>
    );
  const toggle = nested && i.replies > 0 && (
    <button
      className="thread-toggle"
      aria-expanded={expanded}
      onClick={() => expand(!expanded)}
    >
      <ChevronDown size={15} />
      {actionLabel} {i.replies}개 {expanded ? "접기" : "보기"}
    </button>
  );
  const body = (
    <p>
      {i.recipient && <strong>@{i.recipient} </strong>}
      {i.body}
    </p>
  );
  return (
    <article className={compact ? "entry cheer-entry" : "entry"}>
      <Avatar u={i} size={i.kind === "reply" ? 29 : compact ? 32 : 38} />
      <div className="grow min-w-0">
        {head}
        {compact ? (
          <div className="cheer-content">
            {body}
            {toggle}
            {actions}
          </div>
        ) : (
          <>
            {body}
            {source}
            {actions}
          </>
        )}
        {editing && reply && (
          <Composer kind="reply" reply={i} discussion={reply} draft={draft} />
        )}
        {pin && <Pin item={i} />}
        {nested && i.replies > 0 && (
          <div className="nested-replies">
            {!compact && toggle}
            {expanded && <Feed kind="" id={i.id} reply={reply} />}
          </div>
        )}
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
  reply?: Discussion;
}) {
  const { go, revision, now, toast } = useApp();
  const [items, set] = useState<Data[]>(),
    [failed, fail] = useState(false),
    [more, next] = useState(false),
    [tick, update] = useState(0);
  const changed = () => update((v) => v + 1);
  async function load(cursor?: string) {
    const r = await api("feed", { kind, id, mine, popular, cursor });
    return r.items as Data[];
  }
  useEffect(() => {
    let live = true;
    fail(false);
    load()
      .then((v) => {
        if (live) {
          set(v);
          next(v.length === 20);
        }
      })
      .catch((e) => {
        if (!live) return;
        fail(true);
        toast(e.message);
      });
    return () => {
      live = false;
    };
  }, [kind, id, mine, popular, revision, tick]);
  return (
    <div>
      {!items ? (
        <div className="empty">
          {failed ? (
            <button className="chip" onClick={changed}>
              다시 시도
            </button>
          ) : (
            "불러오는 중"
          )}
        </div>
      ) : !items.length ? (
        <div className="empty">
          <Turtle size={44} />
          {id ? "첫 글을 남겨 보세요" : "아직 글이 없어요"}
        </div>
      ) : grid ? (
        <div className="gallery">
          {Array.from({ length: Math.ceil(items.length / 3) }, (_, row) => {
            const group = items.slice(row * 3, row * 3 + 3);
            return (
              <div
                className="gallery-row"
                key={group[0].id}
                style={{ width: (group.length / 3) * 100 + "%" }}
              >
                {group.map((i) => (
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
                        onLoad={(event) => {
                          const img = event.currentTarget;
                          img.parentElement?.style.setProperty(
                            "--photo-ratio",
                            String(frameRatio(img)),
                          );
                        }}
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
            );
          })}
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
  discussion,
  draft,
}: {
  kind: "cheer" | "comment" | "reply";
  id?: string;
  reply?: Data;
  discussion: Discussion;
  draft: [string, (value: string) => void];
}) {
  const { me, go, run, refresh, toast } = useApp();
  const { name, setName, select } = discussion;
  const [body, text] = draft;
  const field = useRef<HTMLTextAreaElement>(null);
  const label =
    kind === "cheer" ? "응원 한마디" : kind === "comment" ? "댓글" : "답글";
  const ready = !!body.trim() && !!(me || name.trim());
  useEffect(() => {
    const input = field.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = input.scrollHeight + "px";
    if (reply && document.activeElement === input)
      input.form?.scrollIntoView({ block: "nearest" });
  }, [body, reply?.id]);
  return (
    <form
      className={reply ? "inline-composer entry-reply" : "inline-composer"}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        run(async () => {
          await api("write", {
            kind,
            name,
            body,
            id: reply ? (reply.kind === "reply" ? reply.parent : reply.id) : id,
            reply: reply?.kind === "reply" ? reply.id : null,
          });
          if (!me) localStorage.guest = name;
          text("");
          field.current?.blur();
          if (reply)
            select((current) => (current === reply.id ? undefined : current));
          await refresh();
          toast("등록했습니다");
        });
      }}
    >
      {reply && (
        <div className="reply-to">
          <strong className="truncate">{reply.nickname} 님에게 답글</strong>
          <button
            type="button"
            aria-label="답글 취소"
            onClick={() => select(undefined)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {!me && (
        <div className="guest-name">
          <input
            aria-label="비회원 이름"
            value={name}
            placeholder="이름"
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" className="chip" onClick={() => go("로그인")}>
            로그인
          </button>
        </div>
      )}
      <div className="compose">
        {me && <Avatar u={me} size={32} />}
        <textarea
          ref={field}
          autoFocus={!!reply}
          aria-label={label + " 남기기"}
          placeholder={label + " 남기기"}
          rows={1}
          maxLength={140}
          value={body}
          onChange={(e) => text(e.target.value)}
          onKeyDown={(e) => {
            if (reply && e.key === "Escape" && !e.nativeEvent.isComposing) {
              select(undefined);
              return;
            }
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229 &&
              (e.ctrlKey || e.metaKey || matchMedia("(pointer:fine)").matches)
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {body.length >= 110 && <small>{body.length}/140</small>}
        <button
          type="submit"
          className="send-message"
          aria-label={label + " 보내기"}
          disabled={!ready}
        >
          <Send size={18} />
        </button>
      </div>
    </form>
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
  const { points } = useTrack("latest"),
    p = points.at(-1);
  // A File keeps its identity when a sibling is deleted or added. Never
  // associate a previous upload with a new selection at the same index.
  const uploaded = useRef(new WeakMap<File, string>());
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const [status, setStatus] = useState("");
  const [issue, setIssue] = useState("");
  async function publish() {
    setIssue("");
    const photos: string[] = [];
    try {
      for (const file of files) {
        let id = uploaded.current.get(file);
        if (!id) {
          const label = `사진 ${photos.length + 1}/${files.length}`;
          setStatus(label + " 준비 중");
          id = await postPhoto(file, (percent) =>
            setStatus(
              label + (percent === 100 ? " 저장 중" : ` · ${percent}%`),
            ),
          );
          uploaded.current.set(file, id);
        }
        photos.push(id);
      }
      setStatus("게시 중…");
      const post = { kind: "post", body, photos, noPin: !enabled };
      // If the response is lost after commit, replay the same request ID.
      const payload = JSON.stringify(post);
      if (attempt.current?.payload !== payload)
        attempt.current = { payload, id: crypto.randomUUID() };
      await api("write", { ...post, postId: attempt.current.id });
      home("게시물");
      toast("저장했습니다");
    } catch (e) {
      const message =
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "연결을 확인하고 다시 시도해 주세요.";
      setIssue(
        message +
          (photos.length
            ? ` 완료한 사진 ${photos.length}장은 다시 보내지 않아요.`
            : ""),
      );
    } finally {
      setStatus("");
    }
  }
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
                  onClick={() => {
                    set(files.filter((_, j) => j !== i));
                    setIssue("");
                  }}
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
                    onChange={(e) => {
                      set(
                        [...files, ...Array.from(e.target.files || [])].slice(
                          0,
                          6,
                        ),
                      );
                      e.target.value = "";
                      setIssue("");
                    }}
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
            readOnly={!!status}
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
        {issue && <small role="alert">{issue}</small>}
        <button
          disabled={!body.trim() || !!status}
          className="primary mt-auto"
          onClick={() =>
            run(async () => {
              if (!thanks) return publish();
              await api("write", {
                kind: "thanks",
                id: arg.id,
                body,
                published: enabled,
              });
              back();
              toast("저장했습니다");
            })
          }
        >
          <Upload />
          {thanks ? "저장" : status || (issue ? "다시 게시하기" : "게시하기")}
        </button>
      </div>
    </>
  );
}
export function Social() {
  const { page, arg, go, admin, back } = useApp(),
    [filter, set] = useState("전체"),
    [popular, sort] = useState(false),
    draft = useState("");
  const discussion = useDiscussion();
  const posts = page === "게시물",
    feed = page === "응원",
    comments = page === "댓글",
    detail = page === "글 보기",
    thread = page === "응원 한마디";
  const parent = useData(detail || thread || comments ? "entry" : "", {
    id: arg.id,
  }).items?.[0];
  if (page === "새 게시물" || page === "후원글 쓰기")
    return <Writer thanks={page === "후원글 쓰기"} />;
  return (
    <div className="screen">
      {!posts && !feed && (
        <Top title={comments ? "댓글 " + (parent?.replies ?? "") : page} />
      )}
      <div className="scroll">
        {posts && arg.grid && (
          <div className="row pad">
            <Avatar size={80} u={{ role: "owner" }} />
            <div>
              <Name u={{ nickname: "김용범", role: "owner" }} />
              <small>
                {stamp(start).slice(0, 5)} → {stamp(planEnd - 1).slice(0, 5)}
              </small>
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
            reply={feed ? discussion : undefined}
            grid={!!arg.grid}
            popular={popular}
          />
        ) : (
          <>
            {parent && !comments && (
              <Entry
                item={parent}
                reply={thread ? discussion : undefined}
                onChange={back}
              />
            )}
            {!detail && (
              <>
                {thread && <h3 className="pad">답글 {parent?.replies}</h3>}
                <Feed kind="" id={arg.id} reply={discussion} />
              </>
            )}
          </>
        )}
      </div>
      {!posts && !detail && !discussion.active && (
        <Composer
          id={arg.id}
          kind={thread ? "reply" : feed ? "cheer" : "comment"}
          discussion={discussion}
          draft={draft}
        />
      )}
    </div>
  );
}
