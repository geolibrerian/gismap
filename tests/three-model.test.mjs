import test from "node:test";
import assert from "node:assert/strict";
import { floatAttributes } from "../js/engines/three/model.js";

class BufferAttribute {
  constructor(array, itemSize, normalized = false) { Object.assign(this, { array, itemSize, normalized, count: array.length / itemSize }); }
  // As three.js: a normalized 8-bit value reads back as 0-1.
  getComponent(index, component) { const value = this.array[index * this.itemSize + component]; return this.normalized ? value / 255 : value; }
}

test("PLY attributes become 32-bit floats whatever type the file used", () => {
  const kept = new BufferAttribute(new Float32Array([0, 0, 1]), 3);
  const geometry = {
    attributes: {
      position: new BufferAttribute(new Float64Array([1.5, -2.25, 3, 4, 5, 6]), 3),
      color: new BufferAttribute(new Uint8Array([255, 0, 51]), 3, true),
      normal: kept,
    },
    setAttribute(name, attribute) { this.attributes[name] = attribute; },
  };
  floatAttributes({ BufferAttribute }, geometry);
  const { position, color, normal } = geometry.attributes;
  assert.ok(position.array instanceof Float32Array && color.array instanceof Float32Array);
  assert.deepEqual([...position.array], [1.5, -2.25, 3, 4, 5, 6]);
  assert.deepEqual([...color.array].map((value) => Math.round(value * 100) / 100), [1, 0, 0.2]);
  assert.equal(color.normalized, false);
  assert.equal(normal, kept, "float attributes are left alone");
});
