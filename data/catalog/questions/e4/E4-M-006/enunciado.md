Você recebe um ponteiro `marks` para um vetor de `number_of_students` notas inteiras em que os índices pares (`0, 2, 4, ...`) representam meninos (`gender == 'b'`) e os índices ímpares (`1, 3, 5, ...`) representam meninas (`gender == 'g'`).

Implemente a função com a assinatura `int marks_summation(const int *marks, int number_of_students, char gender)` que retorne a soma das notas do gênero especificado. Na função `main`, leia `number_of_students` ($1 \le n \le 1000$), as `n` notas e o caractere `gender` (`b` ou `g`), invoque `marks_summation` e imprima o resultado.
