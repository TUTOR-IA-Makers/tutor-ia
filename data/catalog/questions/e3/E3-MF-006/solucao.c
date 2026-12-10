#include <stdio.h>

int main(void) {
    char opiniao[300];
    (void)!fgets(opiniao, sizeof(opiniao), stdin);
    printf("Nao se refuta ciencia com opiniao\n");
    return 0;
}
