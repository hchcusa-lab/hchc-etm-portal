# Private storage stream lifecycle patches

These version-scoped pnpm patches fix the storage transport; they do not raise
or suppress Node's listener limits.

- `@google-cloud/storage`: `createReadStream` previously piped the raw fetch
  response a second time while teeny-request was already piping it into the
  request stream. Together with node-fetch's internal pipeline, large reads
  under backpressure exceeded the default error/close listener limit on the
  raw response's PassThrough. Consume the request stream once instead, retaining
  the existing checksum and decompression transforms. Closing the returned
  stream cancels that request and destroys its response, including late responses.
  Do not destroy the shared HTTP agent: other downloads may still be using it.
  Both ESM and CommonJS builds are patched.
- `teeny-request`: destroying its stream did not cancel an outstanding fetch
  before headers arrived. A request-local AbortController cancels that fetch
  and closes its body. Expected cancellation after destruction is not emitted
  as a new stream error.

`pnpm install --frozen-lockfile` reapplies these patches. When upgrading either
package, reassess the upstream implementations and run:

```sh
pnpm --filter @workspace/api-server test
```

The private-media regression uses a local storage HTTP fixture with the real
installed SDK and transport, large MP4 ranges, slow consumers, simultaneous
requests, disconnects before headers/mid-body, and storage errors/truncation.
It also exercises the same media-serving helper as the authorized portal route.
Its fixture bearer guard is not a replacement for production Clerk/assignment
authorization tests.
