// Built-in worked example, used when no Claude key is configured so the whole flow can be tried offline.
export function sampleScene() {
  return {
    title: 'Eigenvalues of a 2×2 matrix',
    question: 'Find the eigenvalues of A = [[2, 1], [1, 2]].',
    intro_say: 'We are given a two by two matrix A, and we are asked for its eigenvalues. An eigenvalue is a number lambda for which A only stretches some vector, without turning it. We will find those numbers from the characteristic equation.',
    steps: [
      {
        heading: 'What we are looking for',
        say: 'Before any calculation, let us write down exactly what an eigenvalue means, so we know what we are solving for.',
        lines: [
          { write: 'A = [ 2  1 ; 1  2 ]', say: 'First I copy the matrix onto the board. The first row is two, one, and the second row is one, two.' },
          { write: 'A·v = λ·v', say: 'This is the definition. A times a vector v gives back the same vector, only scaled by lambda.' },
        ],
      },
      {
        heading: 'Characteristic equation',
        say: 'To find lambda we move everything to one side. That gives a condition on a determinant, which we can actually compute.',
        lines: [
          { write: '(A − λI)·v = 0', say: 'Bring lambda v to the left. We write lambda times the identity so that we can subtract it from a matrix.' },
          { write: 'det(A − λI) = 0', say: 'A non zero vector v can satisfy this only when the determinant is zero. This is the characteristic equation.' },
        ],
      },
      {
        heading: 'Subtract λ on the diagonal',
        say: 'Now we build the matrix A minus lambda I. Be careful here: lambda is subtracted only from the diagonal entries, not from every entry.',
        lines: [
          { write: '| 2−λ    1  |', say: 'In the first row, two becomes two minus lambda, and the one stays as it is.' },
          { write: '|  1    2−λ | = 0', say: 'In the second row, the one stays, and two becomes two minus lambda. The determinant of this must be zero.' },
        ],
      },
      {
        heading: 'Expand the determinant',
        say: 'For a two by two determinant we multiply the main diagonal and subtract the product of the other diagonal.',
        lines: [
          { write: '(2−λ)(2−λ) − 1·1 = 0', say: 'Main diagonal first: two minus lambda, times two minus lambda. Then subtract one times one.' },
          { write: 'λ² − 4λ + 4 − 1 = 0', say: 'Expanding the square gives lambda squared, minus four lambda, plus four. The minus one is still there.' },
          { write: 'λ² − 4λ + 3 = 0', say: 'Four minus one is three, so we are left with a simple quadratic in lambda.' },
        ],
      },
      {
        heading: 'Solve the quadratic',
        say: 'We now have a quadratic, so we look for two numbers that multiply to three and add to four.',
        lines: [
          { write: '(λ − 1)(λ − 3) = 0', say: 'One and three work: they multiply to three and add to four. So the quadratic factors like this.' },
          { write: 'λ = 1   or   λ = 3', say: 'A product is zero when one of its factors is zero. So lambda is one, or lambda is three.' },
        ],
      },
      {
        heading: 'Quick check',
        say: 'Never stop at the answer. There is a fast check for eigenvalues that takes ten seconds in an exam.',
        lines: [
          { write: '1 + 3 = 4 = trace(A)', say: 'The eigenvalues must add up to the trace, the sum of the diagonal. Two plus two is four, and one plus three is four.' },
          { write: '1 × 3 = 3 = det(A)', say: 'And they must multiply to the determinant. Two times two, minus one times one, is three. Both checks agree.' },
        ],
      },
    ],
    final_answer: 'λ = 1 and λ = 3',
    outro_say: 'So the eigenvalues are one and three. The method is always the same: subtract lambda on the diagonal, set the determinant to zero, solve, and check with trace and determinant.',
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
