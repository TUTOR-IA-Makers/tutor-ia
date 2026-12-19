#include <stdio.h>
#include <stdlib.h>

struct Dragao {
    int forca;
    int bonus;
};

int main(void) {
    int s, n;
    if (scanf("%d %d", &s, &n) != 2) {
        return 0;
    }
    struct Dragao *dragoes = malloc((size_t)n * sizeof(*dragoes));
    if (dragoes == NULL) {
        return 0;
    }
    for (struct Dragao *p = dragoes; p < dragoes + n; p++) {
        if (scanf("%d %d", &p->forca, &p->bonus) != 2) {
            free(dragoes);
            return 0;
        }
    }
    for (int i = 0; i < n - 1; i++) {
        for (struct Dragao *p = dragoes; p < dragoes + n - 1 - i; p++) {
            if (p->forca > (p + 1)->forca) {
                struct Dragao tmp = *p;
                *p = *(p + 1);
                *(p + 1) = tmp;
            }
        }
    }
    int venceu = 1;
    for (const struct Dragao *p = dragoes; p < dragoes + n; p++) {
        if (s > p->forca) {
            s += p->bonus;
        } else {
            venceu = 0;
            break;
        }
    }
    free(dragoes);
    if (venceu) {
        printf("YES\n");
    } else {
        printf("NO\n");
    }
    return 0;
}
