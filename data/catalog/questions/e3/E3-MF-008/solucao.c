#include <stdio.h>

int main(void) {
    int pesos[5] = {300, 1500, 600, 1000, 150};
    int qtd[5];
    (void)!scanf("%d %d %d %d %d", &qtd[0], &qtd[1], &qtd[2], &qtd[3], &qtd[4]);
    int total = 225
        + qtd[0] * pesos[0]
        + qtd[1] * pesos[1]
        + qtd[2] * pesos[2]
        + qtd[3] * pesos[3]
        + qtd[4] * pesos[4];
    printf("%d\n", total);
    return 0;
}
