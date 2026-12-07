#include <stdio.h>

int main(void) {
    int n;
    char s[100005];
    if (scanf("%d %100000s", &n, s) != 2) {
        return 0;
    }
    int anton = 0;
    int danik = 0;
    for (int i = 0; i < n; i++) {
        if (s[i] == 'A') {
            anton++;
        } else {
            danik++;
        }
    }
    if (anton > danik) {
        printf("Anton\n");
    } else if (danik > anton) {
        printf("Danik\n");
    } else {
        printf("Friendship\n");
    }
    return 0;
}
