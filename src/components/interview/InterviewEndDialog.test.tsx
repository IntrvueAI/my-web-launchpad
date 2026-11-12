import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InterviewEndDialog, endReasonCopy } from "./InterviewEndDialog";
import { MedicineTheme } from "@/components/medicine-dashboard/MedicineTheme";

let root: Root, node: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);

describe("Why the interview ended", () => {
  it("explains each way an interview can end", () => {
    expect(endReasonCopy("time_up", "station", true).title).toBe("Time's up");
    expect(endReasonCopy("time_up", "station", true).text).toContain("The clock ran out on this station");
    expect(endReasonCopy("time_up", "station").text).toContain("The clock ran out on the last station");
    expect(endReasonCopy("completed", "question").text).toContain("That was the last question");
    expect(endReasonCopy("candidate", "station").text).toBe("You asked to stop, so Clara wrapped up the interview.");
    expect(endReasonCopy("session_limit", "station", false, 10).text).toContain("reached its 10-minute time limit");
  });

  it("must be answered: get feedback or stay on the page", () => {
    const onFinish = vi.fn(), onStay = vi.fn();
    act(() => root.render(<InterviewEndDialog open reason="time_up" unit="station" single onFinish={onFinish} onStay={onStay} />));
    const dialog = document.body.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("Time's up");
    act(() => button("Get my feedback")!.click());
    expect(onFinish).toHaveBeenCalledTimes(1);
    act(() => button("Stay on this page")!.click());
    expect(onStay).toHaveBeenCalledTimes(1);
  });

  it("says when nothing was answered and paid credits come back", () => {
    act(() => root.render(<InterviewEndDialog open reason="completed" unit="question" unanswered paid onFinish={() => {}} />));
    expect(document.body.textContent).toContain("You didn't answer anything this time, so there's no feedback to give. Your credits will be returned automatically.");
    expect(button("Close the interview")).toBeTruthy();
    act(() => root.render(<InterviewEndDialog open reason="completed" unit="question" unanswered onFinish={() => {}} />));
    expect(document.body.textContent).not.toContain("credits will be returned");
  });

  it("waits while feedback is prepared after the time limit", () => {
    act(() => root.render(<InterviewEndDialog open reason="session_limit" unit="station" limitMinutes={10} preparing onFinish={() => {}} />));
    expect(document.body.textContent).toContain("Your feedback is being prepared now");
    const preparing = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes("Preparing feedback"));
    expect(preparing?.disabled).toBe(true);
    expect(button("Stay on this page")).toBeUndefined();
  });
});

describe("Popups on Medicine pages", () => {
  it("use the page's own colour scheme, and the 11+ colours return when the page closes", () => {
    act(() => root.render(<MedicineTheme><p>Dashboard</p></MedicineTheme>));
    expect(document.body.classList.contains("medicine-portal-theme")).toBe(true);
    expect(document.body.classList.contains("medicine-portal-live")).toBe(false);
    expect(document.body.dataset.medicineTheme).toBe("clinical");
    // The innermost theme decides: an interview room inside the dashboard shell is the live theme.
    act(() => root.render(<MedicineTheme><MedicineTheme live><p>Interview</p></MedicineTheme></MedicineTheme>));
    expect(document.body.classList.contains("medicine-portal-live")).toBe(true);
    act(() => root.render(<p>11+ page</p>));
    expect(document.body.classList.contains("medicine-portal-theme")).toBe(false);
    expect(document.body.dataset.medicineTheme).toBeUndefined();
    act(() => root.render(<MedicineTheme enabled={false}><p>11+ page</p></MedicineTheme>));
    expect(document.body.classList.contains("medicine-portal-theme")).toBe(false);
  });
});
