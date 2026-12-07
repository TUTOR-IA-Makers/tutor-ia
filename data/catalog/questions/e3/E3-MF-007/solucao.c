#include <stdio.h>

int main(void) {
    int m;
    int filhos[3];
    (void)!scanf("%d %d %d", &m, &filhos[0], &filhos[1]);
    filhos[2] = m - filhos[0] - filhos[1];
    int mais_velho = filhos[0];
    if (filhos[1] > mais_velho) {
        mais_velho = filhos[1];
    }
    if (filhos[2] > mais_velho) {
        mais_velho = filhos[2];
    }
    printf("%d\n", mais_velho);
    return 0;
}
