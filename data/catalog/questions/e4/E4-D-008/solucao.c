#include <stdio.h>

int buscar_primeiro(const int nums[], int n, int target) {
    int esq = 0, dir = n - 1, ans = -1;
    while (esq <= dir) {
        int meio = esq + (dir - esq) / 2;
        if (nums[meio] == target) {
            ans = meio;
            dir = meio - 1;
        } else if (nums[meio] < target) {
            esq = meio + 1;
        } else {
            dir = meio - 1;
        }
    }
    return ans;
}

int buscar_ultimo(const int nums[], int n, int target) {
    int esq = 0, dir = n - 1, ans = -1;
    while (esq <= dir) {
        int meio = esq + (dir - esq) / 2;
        if (nums[meio] == target) {
            ans = meio;
            esq = meio + 1;
        } else if (nums[meio] < target) {
            esq = meio + 1;
        } else {
            dir = meio - 1;
        }
    }
    return ans;
}

void search_range(const int nums[], int n, int target, int *first, int *last) {
    *first = buscar_primeiro(nums, n, target);
    *last = buscar_ultimo(nums, n, target);
}

int main(void) {
    int n, target, first, last;
    int nums[10005];
    if (scanf("%d", &n) != 1) {
        return 0;
    }
    for (int i = 0; i < n; i++) {
        if (scanf("%d", &nums[i]) != 1) {
            return 0;
        }
    }
    if (scanf("%d", &target) != 1) {
        return 0;
    }
    search_range(nums, n, target, &first, &last);
    printf("%d %d\n", first, last);
    return 0;
}
