#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
    uint64_t fib[61];
    fib[0] = 0;
    fib[1] = 1;
    for (int i = 2; i <= 60; i++) {
        fib[i] = fib[i - 1] + fib[i - 2];
    }
    int t;
    if (scanf("%d", &t) != 1) {
        return 0;
    }
    for (int i = 0; i < t; i++) {
        int n;
        if (scanf("%d", &n) != 1) {
            return 0;
        }
        printf("Fib(%d) = %" PRIu64 "\n", n, fib[n]);
    }
    return 0;
}
