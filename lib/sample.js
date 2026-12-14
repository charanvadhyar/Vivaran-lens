// Built-in worked example, used when no LLM key is configured so the whole flow can be tried offline.
export function sampleScene() {
  return {
    title: 'Eigenvalues of a 2×2 matrix',
    question: 'Find the eigenvalues of A = [[2, 1], [1, 2]].',
    steps: [
      {
        heading: 'What we are looking for',
        lines: ['A = [ 2  1 ; 1  2 ]', 'Find λ such that A·v = λ·v'],
        narration: 'We want the numbers lambda for which the matrix A only stretches a vector, without turning it.',
      },
      {
        heading: 'Characteristic equation',
        lines: ['det(A − λI) = 0', '| 2−λ   1  |', '|  1   2−λ | = 0'],
        narration: 'Subtract lambda from the diagonal and set the determinant to zero. This is the characteristic equation.',
      },
      {
        heading: 'Expand the determinant',
        lines: ['(2−λ)(2−λ) − 1·1 = 0', 'λ² − 4λ + 4 − 1 = 0', 'λ² − 4λ + 3 = 0'],
        narration: 'Multiply the diagonal, subtract the product of the off-diagonal entries, and simplify to a quadratic.',
      },
      {
        heading: 'Solve the quadratic',
        lines: ['(λ − 1)(λ − 3) = 0', 'λ = 1  or  λ = 3'],
        narration: 'The quadratic factors neatly, giving two eigenvalues, one and three.',
      },
      {
        heading: 'Quick check',
        lines: ['Sum = 1 + 3 = 4 = trace(A)', 'Product = 1 × 3 = 3 = det(A)'],
        narration: 'Always check. The eigenvalues add up to the trace and multiply to the determinant, so we are right.',
      },
    ],
    final_answer: 'λ = 1 and λ = 3',
    quiz: [
      {
        q: 'The sum of the eigenvalues of a matrix equals its…',
        options: ['determinant', 'trace', 'rank', 'largest entry'],
        answer: 1,
        explain: 'The eigenvalues always add up to the trace, the sum of the diagonal entries.',
      },
      {
        q: 'Eigenvalues of [[3, 0], [0, 5]] are…',
        options: ['3 and 5', '0 and 8', '15 and 0', '8 and 15'],
        answer: 0,
        explain: 'For a diagonal matrix the eigenvalues are the diagonal entries themselves.',
      },
    ],
  };
}
