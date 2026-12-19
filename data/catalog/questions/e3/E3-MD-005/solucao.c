#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    int *cartas = malloc((size_t)n * sizeof(*cartas));
    if (cartas == NULL) {
        return 0;
    }
    for (int *p = cartas; p < cartas + n; p++) {
        if (scanf("%d", p) != 1) {
            free(cartas);
            return 0;
        }
    }
    const int *esq = cartas;
    const int *dir = cartas + n - 1;
    int sereja = 0;
    int dima = 0;
    for (int turno = 0; turno < n; turno++) {
        int escolhida;
        if (*esq > *dir) {
            escolhida = *esq;
            esq++;
        } else {
            escolhida = *dir;
            dir--;
        }
        if (turno % 2 == 0) {
            sereja += escolhida;
        } else {
            dima += escolhida;
        }
    }
    free(cartas);
    printf("%d %d\n", sereja, dima);
    return 0;
}
