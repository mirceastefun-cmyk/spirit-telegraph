import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import en from "@/i18n/en.json";
import { ListeningPrompt } from "./ListeningPrompt";

describe("ListeningPrompt", () => {
  it("shows the message in a polite status region only while visible", () => {
    const { rerender } = render(<ListeningPrompt lang="en" visible />);
    expect(screen.getByText(en["knock.needsGesture"])).toBeTruthy();
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");

    rerender(<ListeningPrompt lang="en" visible={false} />);
    expect(screen.queryByText(en["knock.needsGesture"])).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
