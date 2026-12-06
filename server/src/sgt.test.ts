import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeSgtCheck } from './sgt.js'

const W = 'ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX'

test('sgt check: answers from the lookup, caches an hour, then asks again; a failed lookup throws and is not cached', async () => {
  let t = 1_000, calls = 0, fail = false
  const check = makeSgtCheck('http://127.0.0.1:1', () => t, async () => { calls++; if (fail) throw new Error('rpc'); return true })
  assert.equal(await check(W), true); assert.equal(await check(W), true); assert.equal(calls, 1)
  t += 3_600_001; assert.equal(await check(W), true); assert.equal(calls, 2)
  t += 3_600_001; fail = true
  await assert.rejects(check(W), /rpc/); assert.equal(calls, 3)
  fail = false; assert.equal(await check(W), true); assert.equal(calls, 4)
})
