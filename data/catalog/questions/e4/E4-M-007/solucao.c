#include <stdio.h>

int menor_vetor(const int nums[], int n) {
    int menor = nums[0];
    for (int i = 1; i < n; i++) {
        if (nums[i] < menor) {
            menor = nums[i];
        }
    }
    return menor;
}

int maior_vetor(const int nums[], int n) {
    int maior = nums[0];
    for (int i = 1; i < n; i++) {
        if (nums[i] > maior) {
            maior = nums[i];
        }
    }
    return maior;
}

int mdc(int a, int b) {
    if (b == 0) {
        return a;
    }
    return mdc(b, a % b);
}

int find_gcd(const int nums[], int numsSize) {
    return mdc(menor_vetor(nums, numsSize), maior_vetor(nums, numsSize));
}

int main(void) {
    int n;
    int nums[1005];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &nums[i]) != 1) {
            return 0;
        }
    }
    printf("%d\n", find_gcd(nums, n));
    return 0;
}
