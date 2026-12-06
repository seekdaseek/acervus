import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from './config.js'

test('period: a week by default, devnet may shorten it, mainnet never does, bad values are refused', () => {
  assert.equal(loadConfig({}).periodS, 604_800)
  assert.equal(loadConfig({ ACERVUS_NETWORK: 'devnet', ACERVUS_PERIOD_S: '21600' }).periodS, 21_600)
  assert.equal(loadConfig({ ACERVUS_NETWORK: 'mainnet', ACERVUS_PERIOD_S: '21600' }).periodS, 604_800)
  for (const bad of ['1', '299', '604801', 'abc', '3600.5']) assert.throws(() => loadConfig({ ACERVUS_PERIOD_S: bad }), /ACERVUS_PERIOD_S/)
})
