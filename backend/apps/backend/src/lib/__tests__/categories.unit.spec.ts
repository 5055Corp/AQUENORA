import { guessCategory } from "../categories"

describe("guessCategory", () => {
  it("guesses from the product name", () => {
    expect(guessCategory("Plain black bedsheets")).toBe("Home & decor")
    expect(guessCategory("Beddings set")).toBe("Home & decor")
    expect(guessCategory("Bedspread sets")).toBe("Home & decor")
    expect(guessCategory("Cooked Indomie & fried eggs")).toBe("Food & drinks")
    expect(guessCategory("King size duvet sets")).toBe("Home & decor")
    expect(guessCategory("Two-Tone Washed Denim Jeans")).toBe("Fashion & clothing")
    expect(guessCategory("Signature Luxe Lace")).toBe("Fashion & clothing")
    expect(guessCategory("Bone straight wig (22 inch)")).toBe("Beauty & hair")
    expect(guessCategory("Crunchy chin chin")).toBe("Food & drinks")
    expect(guessCategory("Palm oil, 25 litres")).toBe("Food & drinks")
    expect(guessCategory("30-day meal plan e-book")).toBe("Digital products")
  })
  it("no guess when unsure", () => {
    expect(guessCategory("Gift box")).toBeNull()
    expect(guessCategory("Special")).toBeNull()
  })
})
