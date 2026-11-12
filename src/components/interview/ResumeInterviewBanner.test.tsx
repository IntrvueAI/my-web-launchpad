import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const open = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
const end = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/hooks/useResumableInterview", () => ({ useResumableInterview: () => ({ data: open.value }) }));
vi.mock("@/services/SessionService", () => ({ SessionService: { endSession: end } }));
import { ResumeInterviewBanner } from "./ResumeInterviewBanner";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function render(onRejoin = vi.fn(), enabled = true) {
  const node = document.createElement("div");
  document.body.append(node);
  await act(async () => createRoot(node).render(
    <QueryClientProvider client={new QueryClient()}><ResumeInterviewBanner onRejoin={onRejoin} enabled={enabled} /></QueryClientProvider>,
  ));
  return node;
}
// The popup renders at the end of <body>, outside the component's own node.
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
const openInterview = (finished = false) => ({ id: "s1", reference: "REF1", interviewType: "medicine-ethics-practice", lastActivityAt: new Date(Date.now() - 3 * 60000).toISOString(), finished });
afterEach(() => { document.body.innerHTML = ""; sessionStorage.clear(); vi.clearAllMocks(); open.value = null; });

describe("Rejoin popup", () => {
  it("opens as a centred popup that must be answered, and rejoins", async () => {
    open.value = openInterview();
    const onRejoin = vi.fn();
    await render(onRejoin);
    const dialog = document.body.querySelector('[role="alertdialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Your Ethics & judgement is still open");
    expect(dialog.textContent).toContain("Last active 3 minutes ago");
    await act(async () => button("Rejoin interview").click());
    expect(onRejoin).toHaveBeenCalledWith(expect.objectContaining({ id: "medicine-ethics-practice" }), { id: "s1", reference: "REF1" });
  });

  it("lets the student end it instead", async () => {
    open.value = openInterview();
    await render();
    await act(async () => button("End it").click());
    expect(end).toHaveBeenCalledWith("s1", "abandoned");
  });

  it("'Not now' closes the popup and leaves a small reminder that still rejoins", async () => {
    open.value = openInterview();
    const onRejoin = vi.fn();
    await render(onRejoin);
    await act(async () => button("Not now").click());
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.textContent).toContain("Your interview is still open");
    await act(async () => button("Rejoin").click());
    expect(onRejoin).toHaveBeenCalledTimes(1);
    // The choice holds for the rest of the visit.
    document.body.innerHTML = "";
    await render();
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.textContent).toContain("Your interview is still open");
  });

  it("points a finished interview at its feedback, and stays hidden during an interview", async () => {
    open.value = openInterview(true);
    await render();
    expect(document.body.textContent).toContain("Open it to see the transcript and get your feedback");
    expect(button("See feedback")).toBeTruthy();
    document.body.innerHTML = "";
    const hidden = await render(vi.fn(), false);
    expect(hidden.textContent).toBe("");
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
  });
});
