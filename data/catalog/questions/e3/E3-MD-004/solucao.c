#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct Time {
    char nome[15];
    int gols;
};

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    struct Time *times = malloc((size_t)n * sizeof(*times));
    if (times == NULL) {
        return 0;
    }
    int qtd_times = 0;
    char leitura[15];
    for (int i = 0; i < n; i++) {
        if (scanf("%10s", leitura) != 1) {
            free(times);
            return 0;
        }
        struct Time *encontrado = NULL;
        for (struct Time *p = times; p < times + qtd_times; p++) {
            if (strcmp(p->nome, leitura) == 0) {
                encontrado = p;
                break;
            }
        }
        if (encontrado != NULL) {
            encontrado->gols++;
        } else {
            strcpy(times[qtd_times].nome, leitura);
            times[qtd_times].gols = 1;
            qtd_times++;
        }
    }
    const struct Time *vencedor = times;
    for (const struct Time *p = times + 1; p < times + qtd_times; p++) {
        if (p->gols > vencedor->gols) {
            vencedor = p;
        }
    }
    printf("%s\n", vencedor->nome);
    free(times);
    return 0;
}
