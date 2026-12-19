#include <stdio.h>
#include <stdlib.h>

struct Uniforme {
    int casa;
    int visitante;
};

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    struct Uniforme *equipes = malloc((size_t)n * sizeof(*equipes));
    if (equipes == NULL) {
        return 0;
    }
    for (struct Uniforme *p = equipes; p < equipes + n; p++) {
        if (scanf("%d %d", &p->casa, &p->visitante) != 2) {
            free(equipes);
            return 0;
        }
    }
    int conflitos = 0;
    for (const struct Uniforme *mandante = equipes; mandante < equipes + n; mandante++) {
        for (const struct Uniforme *adversario = equipes; adversario < equipes + n; adversario++) {
            if (mandante != adversario && mandante->casa == adversario->visitante) {
                conflitos++;
            }
        }
    }
    free(equipes);
    printf("%d\n", conflitos);
    return 0;
}
