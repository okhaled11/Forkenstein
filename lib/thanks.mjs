import { safe, home, json, check, hash, save } from "./io.mjs";
import { message } from "./brief.mjs";
import fs from "node:fs";

async function github(query, variables) {
  const token = process.env.FORKENSTEIN_THANKS_TOKEN;
  check(token, "Set FORKENSTEIN_THANKS_TOKEN to publish");
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  check(response.ok, "GitHub returned HTTP " + response.status);
  const result = await response.json();
  check(
    !result.errors,
    "Check GitHub Discussions permissions and the destination",
  );
  return result.data;
}

export async function thanks(
  id,
  index,
  destination,
  confirmation,
  api = github,
) {
  check(
    typeof id === "string" && /^[\w-]+$/.test(id) && /^[1-9]\d*$/.test(index),
    "Supply --run and a decision number starting at 1",
  );
  const n = json(safe(home, "notes/" + id + ".json"))[Number(index) - 1];
  check(
    n && ["used", "learned"].includes(n.status),
    "Only used or learned decisions can be shared",
  );
  const match =
    /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/discussions\/([1-9]\d*)$/.exec(
      destination,
    );
  check(
    match && n.source === match[1] + "/" + match[2],
    "Choose a discussion in the source repository",
  );
  const [, owner, name, num] = match;
  const data = json(
    safe(
      home,
      id.startsWith("find-")
        ? "discovery/" + id + ".json"
        : "runs/" + id + "/run.json",
    ),
  );
  const c = (data.matches || data.rows).find((r) => r.repo === n.source);
  const sha = c?.commit || c?.sha;
  const hit = c?.evidence?.find((h) => h.file === n.file);
  check(
    /^[a-f0-9]{40}$/.test(sha) &&
      (hit || c.included?.includes(n.file)) &&
      /^[\w.+@/-]+$/.test(n.file) &&
      !n.file.split("/").some((p) => !p || p === "." || p === ".."),
    "Expected a pinned public source file",
  );
  const url =
    "https://github.com/" +
    n.source +
    "/blob/" +
    sha +
    "/" +
    n.file +
    (hit ? "#L" + Number(hit.line) : "");
  const body = message(n.source, n.status, url);
  const confirm = hash(JSON.stringify([destination, body])).slice(0, 16);
  if (confirmation === undefined) return { destination, body, confirm };
  check(confirmation === confirm, "Preview again and confirm the exact draft");
  const receipt = safe(
    home,
    "thanks/" + hash(destination.toLowerCase()) + ".json",
  );
  check(
    !fs.existsSync(receipt),
    "Already sent or pending. Check the discussion.",
  );
  const result = await api(
    "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){discussion(number:$number){id url locked}}}",
    { owner, name, number: Number(num) },
  );
  const d = result.repository?.discussion;
  check(
    d?.id && !d.locked && d.url === destination,
    "Discussion unavailable, moved or locked",
  );
  save(receipt, { destination, status: "pending" }, true);
  const sent = await api(
    "mutation($id:ID!,$body:String!){addDiscussionComment(input:{discussionId:$id,body:$body}){comment{url}}}",
    { id: d.id, body },
  );
  const comment = sent.addDiscussionComment?.comment?.url;
  check(comment, "Check the discussion before retrying");
  save(receipt, { destination, comment });
  return { comment };
}
