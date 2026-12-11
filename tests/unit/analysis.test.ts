import { describe, expect, it } from "vitest";
import { demoEmbedding, describeObject, dimensions, validateEmbedding } from "../../supabase/functions/_shared/analysis";

describe("contrato del análisis de objetos", () => {
  it("produce el mismo vector unitario para los sinónimos de la demo", () => {
    const lost = demoEmbedding(describeObject(["Audífonos inalámbricos negros con estuche"]));
    const found = demoEmbedding(describeObject(["Auriculares Bluetooth negros con estuche"]));
    expect(lost).toHaveLength(dimensions);
    expect(Math.hypot(...lost)).toBeCloseTo(1, 10);
    expect(lost).toEqual(found);
    expect(validateEmbedding(found)).toBe(found);
  });

  it("limita el texto canónico al vocabulario de objetos", () => {
    expect(describeObject(["Sofía dejó una mochila de lona azul en el Paseo Escalón. 55512345 sofia@example.com"]))
      .toBe("mochila lona azul");
  });

  it("rechaza vectores vacíos, no finitos o con una dimensión incorrecta", () => {
    expect(() => validateEmbedding([1, 2])).toThrow();
    expect(() => validateEmbedding(new Array(dimensions).fill(0))).toThrow();
    expect(() => validateEmbedding(new Array(dimensions).fill(Infinity))).toThrow();
  });
});
