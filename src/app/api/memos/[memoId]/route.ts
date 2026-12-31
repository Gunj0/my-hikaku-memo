import { NextResponse } from "next/server";

import { comparisonMemoUpdatePayloadSchema } from "@/lib/comparison-schemas";
import {
  badRequestResponse,
  jsonError,
  notFoundResponse,
  withAuth,
} from "@/lib/server/api";
import {
  MEMO_CONFLICT,
  deleteComparisonMemo,
  getComparisonMemo,
  updateComparisonMemo,
} from "@/lib/server/comparison-memos";

type RouteContext = {
  params: Promise<{
    memoId: string;
  }>;
};

const MEMO_NOT_FOUND_MESSAGE = "指定したメモが見つかりません。";

export const GET = withAuth<RouteContext>(async (userId, _request, context) => {
  const { memoId } = await context.params;
  const memo = await getComparisonMemo(userId, memoId);

  if (!memo) {
    return notFoundResponse(MEMO_NOT_FOUND_MESSAGE);
  }

  return NextResponse.json({ memo });
});

export const PUT = withAuth<RouteContext>(async (userId, request, context) => {
  const json = await request.json().catch(() => null);
  const parsed = comparisonMemoUpdatePayloadSchema.safeParse(json);

  if (!parsed.success) {
    return badRequestResponse("保存データの形式が正しくありません。");
  }

  const { memoId } = await context.params;
  const { expectedUpdatedAt, ...payload } = parsed.data;
  const memo = await updateComparisonMemo(
    userId,
    memoId,
    payload,
    expectedUpdatedAt,
  );

  if (memo === MEMO_CONFLICT) {
    return jsonError("このメモは別の画面や端末で更新されています。", 409);
  }

  if (!memo) {
    return notFoundResponse(MEMO_NOT_FOUND_MESSAGE);
  }

  return NextResponse.json({ memo });
});

export const DELETE = withAuth<RouteContext>(
  async (userId, _request, context) => {
    const { memoId } = await context.params;
    const deleted = await deleteComparisonMemo(userId, memoId);

    if (!deleted) {
      return notFoundResponse(MEMO_NOT_FOUND_MESSAGE);
    }

    return new NextResponse(null, { status: 204 });
  },
);
