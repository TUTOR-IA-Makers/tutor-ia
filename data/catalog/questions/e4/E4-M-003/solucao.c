#include <stdio.h>
#include <string.h>

void reverse_string(char *s, int esq, int dir) {
    if (esq >= dir) {
        return;
    }
    char tmp = s[esq];
    s[esq] = s[dir];
    s[dir] = tmp;
    reverse_string(s, esq + 1, dir - 1);
}

int main(void) {
    char s[1005];
    if (scanf("%1000s", s) != 1) {
        return 0;
    }
    reverse_string(s, 0, (int)strlen(s) - 1);
    printf("%s\n", s);
    return 0;
}
