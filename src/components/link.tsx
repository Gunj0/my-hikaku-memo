import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * 先読み（prefetch）を既定で止めた Link。アプリ内のリンクは必ずこれを使う。
 *
 * 全ページが動的で loading.tsx も無いため、先読みしても表示できる中身は届かない。
 * 一方で、画面に入ったリンクごとに Worker が起動し、ホームを 1 回開くだけで
 * 17 回の余計なリクエストになって CPU 制限（error 1102）を招いていた。
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
