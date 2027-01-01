// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RunView } from "@/components/run/run-view";
import { StartForm } from "@/components/start-form";
import type { View } from "@/src/demo";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const calls: { url: string; body: unknown }[] = [];
let now: View;
beforeEach(() => {
  calls.length = 0;
  // jsdom has no top layer. These stand in for it, as UI SDK's testing notes advise.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.show = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  HTMLElement.prototype.showPopover = function () {};
  HTMLElement.prototype.hidePopover = function () {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = function () {};
  Element.prototype.checkVisibility = () => true;
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url === "/api/runs") return Response.json({ run: "run_1" });
    if (url.includes("/record")) return Response.json({ system: "chats", id: "CH-1", kind: "chat", title: "", body: "visitor: hi its Kavi" });
    return Response.json(now);
  });
});
afterEach(cleanup);

const item = (id: string, action: View["plan"][number]["action"], more = {}) => ({ system: "chats" as const, id, title: "", action, why: `Why ${id}`, quotes: ["Kavi"], words: [], rule: "", look: 0, ...more });
const base: View = {
  id: "run_1", status: "waiting", letter: "Delete me. Kavya", name: "Kavya", standIn: false, working: false, kills: 0, receipt: null, error: null,
  tiles: ["CH-1", "CH-2", "CH-3"].map((id) => ({ system: "chats", id, kind: "chat", now: "there" })),
  plan: [item("CH-1", "erase"), item("CH-2", "ask"), item("CH-3", "redact", { words: ["Kavya"] })],
  events: [{ id: 1, at: "", kind: "learned", system: null, text: "Learned 1 more way this person appears", data: { identifiers: [{ kind: "nickname", value: "Kavi" }] } }],
};

it("shows the plan, takes an answer, and approves only after a second yes", async () => {
  now = base;
  const user = userEvent.setup();
  render(<RunView first={base} />);
  expect(screen.getByRole("heading", { name: "Forgetting Kavya" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "CH-1: Theirs" })).toBeTruthy();
  await user.click(screen.getByRole("radio", { name: "Theirs, delete it" }));
  await user.click(screen.getByRole("button", { name: "Approve the Plan" }));
  expect(calls.some((c) => c.url.endsWith("/approve"))).toBe(false);
  await user.click(await screen.findByRole("button", { name: "Delete Them" }));
  await waitFor(() => expect(calls.find((c) => c.url.endsWith("/approve"))?.body).toEqual({ answers: { "chats/CH-2": "erase" }, spare: [] }));
  expect(calls.filter((c) => c.url.endsWith("/approve"))).toHaveLength(1);
});

it("opens a record from the map", async () => {
  now = base;
  render(<RunView first={base} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "CH-1: Theirs" }));
  expect(await screen.findByText("visitor: hi its Kavi")).toBeTruthy();
});

it("offers the plug only while a worker is at it", async () => {
  now = { ...base, status: "erasing", working: true };
  render(<RunView first={now} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "Pull the Plug" }));
  await waitFor(() => expect(calls.some((c) => c.url.endsWith("/stop"))).toBe(true));
  cleanup();
  now = { ...base, status: "erasing", working: false, kills: 1 };
  render(<RunView first={now} />);
  expect((screen.getByRole("button", { name: "Pull the Plug" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/The worker is dead/)).toBeTruthy();
});

it("starts with a person the visitor wrote", async () => {
  const user = userEvent.setup();
  render(<StartForm people={[{ id: "kavya", name: "Kavya Raman", trap: "A nickname", letter: "Delete me" }]} />);
  await user.click(screen.getByRole("radio", { name: "Write my own" }));
  const name = screen.getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "Jo March");
  await user.click(screen.getByRole("button", { name: /Hide Them and Start/ }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/r/run_1"));
  expect(calls[0]?.body).toMatchObject({ own: { name: "Jo March", usual: true, notes: [{ where: "chats", whose: "theirs" }, { where: "mail" }] } });
});
