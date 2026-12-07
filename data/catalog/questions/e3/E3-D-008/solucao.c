#include <stdio.h>

int main(void) {
    char s[105];
    if (scanf("%100s", s) != 1) {
        return 0;
    }
    for (char *p = s; *p != '\0'; p += 2) {
        for (char *q = p + 2; *q != '\0'; q += 2) {
            if (*q < *p) {
                char tmp = *p;
                *p = *q;
                *q = tmp;
            }
        }
    }
    printf("%s\n", s);
    return 0;
}
