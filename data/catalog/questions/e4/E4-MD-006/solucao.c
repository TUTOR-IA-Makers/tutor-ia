#include <stdio.h>

long long mod_pow(long long base, long long exp, long long mod) {
    if (exp == 0) {
        return 1;
    }
    long long metade = mod_pow(base, exp / 2, mod);
    long long res = (metade * metade) % mod;
    if (exp % 2 == 1) {
        res = (res * (base % mod)) % mod;
    }
    return res;
}

int count_good_numbers(long long n) {
    long long mod = 1000000007LL;
    long long pares = (n + 1) / 2;
    long long impares = n / 2;
    long long ans = (mod_pow(5, pares, mod) * mod_pow(4, impares, mod)) % mod;
    return (int)ans;
}

int main(void) {
    long long n;
    if (scanf("%lld", &n) != 1) {
        return 0;
    }
    printf("%d\n", count_good_numbers(n));
    return 0;
}
