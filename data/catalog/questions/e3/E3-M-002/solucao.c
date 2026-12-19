#include <stdio.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    int x[1005];
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &x[i]) != 1) {
            return 0;
        }
    }
    int menor = x[0];
    int pos = 0;
    for (int i = 1; i < n; i++) {
        if (x[i] < menor) {
            menor = x[i];
            pos = i;
        }
    }
    printf("Menor valor: %d\nPosicao: %d\n", menor, pos);
    return 0;
}
