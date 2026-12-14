import { describe, expect, it, vi } from "vitest";

import { ValidationError } from "../src/helpers/validation.js";
import { getPageMarkdown } from "../src/page/markdown.js";
import type { PageConfig } from "../src/page/schema.js";
import { getPageText } from "../src/page/text.js";

const location = "guide/error-messages";

const validContent = [{ tag: "text", text: "正文" }];

const createPage = (page: Partial<PageConfig>): PageConfig =>
  ({ title: "页面", content: validContent, ...page }) as PageConfig;

/**
 * 捕获同步异常，未抛出时直接让测试失败
 *
 * @param fn - 待执行的回调
 * @returns 捕获到的异常
 */
const capture = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (err) {
    return err as Error;
  }

  throw new Error("expected an error to be thrown");
};

/**
 * 断言异常为 `ValidationError`，并把类型收窄给后续断言使用
 *
 * @param err - 捕获到的异常
 * @returns 收窄为 `ValidationError` 的异常
 */
const asValidationError = (err: Error): ValidationError => {
  expect(err).toBeInstanceOf(ValidationError);

  if (!(err instanceof ValidationError)) throw new TypeError("expected a ValidationError");

  return err;
};

const pipelines = [
  {
    name: "getPageText",
    run: (page: PageConfig, check = false): string => getPageText(page, location, { check }),
  },
  {
    name: "getPageMarkdown",
    run: (page: PageConfig, check = false): string => getPageMarkdown(page, { location, check }),
  },
];

describe.each(pipelines)("$name 错误文案", ({ run }) => {
  it("缺少 page 时抛出中文普通 Error", () => {
    const err = capture(() => run(null as unknown as PageConfig));

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ValidationError);
    expect(err.message).toContain(`${location} 页面数据不存在`);
  });

  it("缺少 content 时抛出精确的中文普通 Error，而不是重复包装的文案", () => {
    const err = capture(() => run({ title: "无内容页面" } as unknown as PageConfig));

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ValidationError);
    // 精确断言：文案只出现一次 location，也不再追加「页面内容处理失败」前缀
    expect(err.message).toBe(`${location} 页面缺少可渲染内容`);
    expect(err.message).not.toMatch(/doesn't contain anything/u);
  });

  it("check=true 且缺少 content 时抛出内容校验失败", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const err = capture(() => run({ title: "无内容页面" } as unknown as PageConfig, true));

      expect(err).toBeInstanceOf(ValidationError);
      expect(err.message).toContain(`${location} 页面内容校验失败`);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("content 为空数组时保持宽松生成，不抛错", () => {
    const page = createPage({ content: [] });

    expect(() => run(page)).not.toThrow();
  });

  it("content 组件非法时归为内容处理失败", () => {
    const err = capture(() => run(createPage({ content: [null] } as never)));

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ValidationError);
    expect(err.message).toContain(`${location} 页面内容处理失败`);
    expect(err.message).not.toContain("页面配置处理失败");
    // 保留原始异常，便于定位组件级问题
    expect(err.cause).toBeInstanceOf(Error);
  });

  it("page config 非法时归为配置处理失败", () => {
    const err = capture(() => run(createPage({ title: undefined })));

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ValidationError);
    expect(err.message).toContain(`${location} 页面配置处理失败`);
    expect(err.message).not.toContain("页面内容处理失败");
    // 保留 cause 链
    expect(err.cause).toBeInstanceOf(Error);
  });

  it("配置校验失败时提示「配置」而不是「内容」", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const err = capture(() => run(createPage({ title: "长".repeat(31) }), true));
      const validationError = asValidationError(err);

      expect(err.message).toContain(`${location} 页面配置校验失败`);
      expect(err.message).not.toContain("页面内容校验失败");
      expect(validationError.issues.length).toBeGreaterThan(0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
