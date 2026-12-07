#include <stdio.h>

int kth_grammar(int n, int k) {
    if (n == 1) {
        return 0;
    }
    int pai = kth_grammar(n - 1, (k + 1) / 2);
    if (k % 2 == 1) {
        return pai;
    }
    return 1 - pai;
}

int main(void) {
    int n, k;
    if (scanf("%d %d", &n, &k) != 2) {
        return 0;
    }
    printf("%d\n", kth_grammar(n, k));
    return 0;
}
