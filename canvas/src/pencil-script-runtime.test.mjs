import assert from "node:assert/strict";
import test from "node:test";
import { executePencilScript, parsePencilScriptHeader, preparePencilScriptRuntime } from "./pencil-script-runtime.mjs";

const SCRIPT = `/**
 * @schema 2.17
 * @input columns: number(min=1, max=5) = 3
 * @input color: color = #3B82F6
 * @input layout: enum("grid", "stack") = "grid"
 */
return Array.from({ length: pencil.input.columns }, (_, index) => ({
  type: "rectangle",
  x: index * (pencil.width / pencil.input.columns),
  width: pencil.width / pencil.input.columns,
  height: pencil.height,
  fill: pencil.input.color,
  name: pencil.input.layout + Math.random(),
}));`;

test("rejects missing schema, invalid inputs, non-arrays, and output over 1000 nodes", async () => {
  await preparePencilScriptRuntime();
  assert.throws(() => parsePencilScriptHeader("return [];"), /leading/);
  assert.throws(() => executePencilScript(SCRIPT, { width: 10, height: 10, inputs: { color: "blue" } }), /hex color/);
  assert.throws(() => executePencilScript("/** @schema 2.17 */\nreturn {};", { width: 10, height: 10 }), /must return an array/);
  assert.throws(() => executePencilScript("/** @schema 2.17 */\nreturn Array.from({length: 1001}, () => ({type:'rectangle'}));", { width: 10, height: 10 }), /more than 1000/);
});
