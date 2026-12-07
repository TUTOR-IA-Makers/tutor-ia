#include <stdio.h>

int find_the_winner(int n, int k) {
    if (n == 1) {
        return 1;
    }
    return (find_the_winner(n - 1, k) + k - 1) % n + 1;
}

int main(void) {
    int n, k;
    if (scanf("%d %d", &n, &k) != 2) {
        return 0;
    }
    printf("%d\n", find_the_winner(n, k));
    return 0;
}
