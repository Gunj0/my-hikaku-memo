// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- 生成物の有無で型エラーの有無が変わり、@ts-expect-error は使えない
// @ts-ignore ビルド時に生成されるため、型チェックの時点では存在しないことがある
import openNextWorker from "./.open-next/worker.js";
import { servePage } from "./src/lib/server/page-cache";

type WorkerEnv = CloudflareEnv & {
  CF_VERSION_METADATA: WorkerVersionMetadata;
};

const worker: ExportedHandler<WorkerEnv> = {
  async fetch(request, env, ctx) {
    return servePage(request as unknown as Request, {
      cache: (caches as unknown as { default: Cache }).default,
      database: env.DB,
      deploymentId: env.CF_VERSION_METADATA.id,
      waitUntil: (promise) => ctx.waitUntil(promise),
      render: () => openNextWorker.fetch(request, env, ctx),
    });
  },
};

export default worker;
