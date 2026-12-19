Implemente uma função recursiva com a assinatura `int count_operations(int num1, int num2)` que receba dois inteiros não negativos `num1` e `num2` ($0 \le \text{num1}, \text{num2} \le 10^5$) e retorne o número de operações necessárias para que `num1 == 0` ou `num2 == 0`, sabendo que em cada operação, se `num1 >= num2`, subtrai-se `num2` de `num1`; caso contrário, subtrai-se `num1` de `num2`.

Na função `main`, leia `num1` e `num2`, chame `count_operations(num1, num2)` e imprima o valor retornado.
