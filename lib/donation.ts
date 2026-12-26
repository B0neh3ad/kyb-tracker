import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  Context,
  one,
  rows,
  check,
  audit,
  open,
  seal,
  digest,
  local,
} from "./db";
import { alias } from "./auth";
const field = z.string().trim().min(1).max(40);
const amount = z.int().positive().max(999999999);
const mode = z.enum(["named", "anonymous", "private"]);

// Archived in deployed environments. Keep the original intake flow available
// to the local test database so donation review can still be exercised end to end.
export function donationIntakeOpen() {
  return local() && process.env.DONATIONS === "1";
}
// Return only the fields the donor agreed to publish on the live map.
export async function mapDonations({ tx }: Context) {
  return rows(
    tx,
    // Match kyb.ranking's grouping before expanding deposits. Guests can
    // share a nickname, and donations without a message still count.
    sql`with ranked as (
      select array_agg(d.id) as deposits, rank() over (order by sum(d.amount) desc) as place
      from kyb.deposits d left join kyb.requests r on r.id=d.request
      where d.cancelled is null and d.mode!='private'
      group by d.uid,d.donor,d.mode,r.guest
    ), podium as (
      select unnest(deposits) as deposit, place::int as rank from ranked where place<=3
    )
    select r.map_message as message,
    case when d.mode='named' then coalesce(u.nickname,d.donor,'익명') else '익명' end nickname,
    case when d.mode!='private' then d.amount end amount,
    u.avatar, u.color, podium.rank
    from kyb.deposits d left join kyb.requests r on r.id=d.request
    left join kyb.users u on d.mode='named' and d.uid=u.id
    left join podium on podium.deposit=d.id
    where d.cancelled is null and (d.request is null or r.status='approved')
    order by coalesce(r.updated,d.at) desc, d.id desc limit 3`,
  );
}
export async function donation(c: Context, a: string, b: any) {
  const { me, admin, tx } = c;
  const uid = me?.id || null;
  const intakeOpen = donationIntakeOpen();
  if (a === "support") {
    const account = intakeOpen
      ? await one(tx, sql`select * from kyb.accounts order by at desc limit 1`)
      : undefined;
    return {
      ...(account && { account: { ...account, number: open(account.number) } }),
      items: await rows(
        tx,
        sql`select rank,total,case when mode='named' then coalesce(nickname,donor) else '익명' end nickname,coalesce(uid=${uid},false) mine from kyb.ranking left join kyb.users on uid=id order by rank`,
      ),
    };
  }
  const guest = uid ? null : digest("donation:" + c.actor);
  const ownRequest = uid ? sql`uid=${uid}` : sql`guest=${guest}`;
  if (a === "guestRequests") {
    check(guest);
    return {
      items: await rows(
        tx,
        sql`select id,amount,mode,guest_name,map_message,at,status,reason,version,account from kyb.requests where ${ownRequest} and status!='cancelled' order by at desc`,
      ),
    };
  }
  if (a === "mine") {
    check(me);
    return {
      items: await rows(
        tx,
        sql`select r.id,r.amount,r.mode,r.map_message,r.at,r.status,r.reason,r.version,r.account,d.id deposit,e.body,e.published from kyb.requests r left join kyb.deposits d on d.request=r.id and d.cancelled is null left join kyb.entries e on e.deposit=d.id and not e.hidden where r.uid=${uid} and r.status!='cancelled' order by r.at desc`,
      ),
      ranks: await rows(
        tx,
        sql`select mode,rank,total from kyb.ranking where uid=${uid} order by rank`,
      ),
      history: await rows(
        tx,
        sql`select mode,rank,amount,at from kyb.history where uid=${uid} order by at desc`,
      ),
      ...(await one(
        tx,
        sql`select (select sum(amount) from kyb.deposits where uid=${uid} and cancelled is null) total,(select count(*) from kyb.entries where uid=${uid} and kind='comment' and not hidden) comments`,
      )),
    };
  }
  if (a === "pendingDonations") {
    check(admin);
    // Compare timestamps as well as counts. New and resolved requests may cancel out.
    return one(
      tx,
      sql`select count(*)::int as count,
      (extract(epoch from max(updated))*1000000)::bigint as latest
      from kyb.requests where status='pending'`,
    );
  }
  if (a === "reviews" || a === "ledger") {
    check(admin);
    const items = await rows(
      tx,
      a === "reviews"
        ? sql`select r.id,r.uid,r.account,r.sender,r.amount,r.mode,r.guest_name,r.map_message,r.status,r.reason,r.at,r.version,u.nickname,u.avatar,u.color from kyb.requests r left join kyb.users u on r.uid=u.id where ${b.pendingOnly ? sql`r.status='pending'` : sql`r.status!='cancelled'`} order by r.updated desc ${b.pendingOnly ? sql`limit 3` : sql``}`
        : sql`select d.*,u.nickname from kyb.deposits d left join kyb.users u on d.uid=u.id where cancelled is null order by d.at desc`,
    );
    return { items: items.map((i) => ({ ...i, sender: open(i.sender) })) };
  }
  if (["request", "manual", "account", "revise"].includes(a)) {
    check(intakeOpen, "후원 접수가 종료됐습니다");
  }
  if (a === "request" || a === "cancel") {
    check(
      (b.guest === true) === !me,
      "로그인 상태가 변경됐어요. 새로고침해 주세요.",
      409,
    );
  } else check(admin && me);
  check(process.env.STOP_DONATIONS !== "1", "후원 처리가 일시 중단됐습니다");
  await tx.execute(sql`select pg_advisory_xact_lock(20261221)`);
  if (a === "account") {
    check(
      me && b.consent === true && Date.now() - Date.parse(me.verified) < 300000,
      "관리자 재인증이 필요합니다",
    );
    const n = z
      .string()
      .regex(/^[0-9-]{6,30}$/)
      .parse(b.number);
    const account = await one(
      tx,
      sql`insert into kyb.accounts(bank,holder,number) values(${field.parse(b.bank)},${field.parse(b.holder)},${seal(n)}) returning id`,
    );
    await audit(c, a, account.id);
    return account;
  }
  const id = z.uuid().parse(b.id);
  if (a === "request") {
    check(b.consent === true);
    const v = amount.parse(b.amount),
      m = mode.parse(b.mode),
      sender = seal(field.parse(b.sender));
    const message =
      z.string().trim().max(60).optional().parse(b.map_message) || null;
    const guestName =
      guest && m === "named"
        ? z.string().trim().min(1).max(20).parse(b.guest_name)
        : null;
    if (b.version) {
      check(
        await one(
          tx,
          sql`update kyb.requests set sender=${sender},map_message=${message},guest_name=${guestName},mode=${m},amount=${v},status='pending',reason=null,updated=now(),version=version+1 where id=${id} and ${ownRequest} and status in ('pending','revise') and version=${b.version} returning id`,
        ),
      );
    } else {
      check(
        await one(
          tx,
          sql`select id from kyb.accounts where id=${z.uuid().parse(b.account)}`,
        ),
      );
      await tx.execute(
        sql`insert into kyb.requests(id,uid,guest,guest_name,map_message,account,sender,amount,mode) values(${id},${uid},${guest},${guestName},${message},${b.account},${sender},${v},${m})`,
      );
    }
    return audit(c, a, id);
  }
  if (a === "cancel" || a === "revise") {
    check(
      await one(
        tx,
        sql`update kyb.requests set status=${a === "cancel" ? "cancelled" : "revise"},reason=${a === "cancel" ? null : field.parse(b.reason)},version=version+1,updated=now() where id=${id} and version=${b.version} and (${a === "cancel"} and ${ownRequest} and status in ('pending','revise') or ${a === "revise"} and status='pending') returning id`,
      ),
    );
    return audit(c, a, id);
  }
  if (a === "void") {
    const old = await one(
      tx,
      sql`update kyb.deposits set cancelled=${field.parse(b.reason)} where id=${id} and cancelled is null returning request`,
    );
    check(old);
    await tx.execute(
      sql`update kyb.requests set status='cancelled',version=version+1,updated=now() where id=${old.request}`,
    );
    await tx.execute(
      sql`update kyb.entries set hidden=true where deposit=${id}`,
    );
  } else {
    check(b.confirmed === true);
    if (a === "manual") {
      check(b.consent === true);
      await tx.execute(
        sql`insert into kyb.deposits(id,account,donor,sender,amount,mode,ref) values(${id},${z.uuid().parse(b.account)},${alias(b.donor)},${seal(field.parse(b.sender))},${amount.parse(b.amount)},${mode.parse(b.mode)},${b.ref ? field.parse(b.ref) : crypto.randomUUID()})`,
      );
    } else {
      check(a === "approve");
      const r = await one(
        tx,
        sql`select * from kyb.requests where id=${id} and status='pending' and version=${b.version} for update`,
      );
      check(r, "이미 처리되었거나 변경된 신청입니다", 409);
      if (b.link) {
        check(
          await one(
            tx,
            sql`update kyb.deposits set request=${id},uid=${r.uid},mode=${r.mode},donor=${r.guest_name} where id=${z.uuid().parse(b.link)} and request is null and cancelled is null and account=${r.account} and amount=${r.amount} returning id`,
          ),
        );
      } else {
        await tx.execute(
          sql`insert into kyb.deposits(id,request,account,uid,donor,sender,amount,mode,ref) values(gen_random_uuid(),${id},${r.account},${r.uid},${r.guest_name},${r.sender},${r.amount},${r.mode},${b.ref ? field.parse(b.ref) : crypto.randomUUID()})`,
        );
      }
      await tx.execute(
        sql`update kyb.requests set status='approved',updated=now(),version=version+1 where id=${id}`,
      );
    }
  }
  await tx.execute(sql`with previous as (select distinct on(uid,mode) * from kyb.history order by uid,mode,at desc)
 insert into kyb.history(uid,mode,amount,rank,at)
 select coalesce(n.uid,h.uid),coalesce(n.mode,h.mode),coalesce(n.total,0),n.rank,clock_timestamp() from (select * from kyb.ranking where uid is not null) n full join previous h using(uid,mode)
 where (coalesce(n.total,0),n.rank) is distinct from (h.amount,h.rank)`);
  await audit(c, a, id);
}
