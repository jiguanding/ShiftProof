#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdio.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>
/* Process-level defense in depth; this does not replace a host firewall. */
static int local(const struct sockaddr *a,socklen_t n){
 if(!a)return 1;
 if(a->sa_family==AF_UNIX||a->sa_family==AF_UNSPEC)return 1;
 if(a->sa_family==AF_INET&&n>=sizeof(struct sockaddr_in))return (ntohl(((const struct sockaddr_in*)a)->sin_addr.s_addr)>>24)==127;
 if(a->sa_family==AF_INET6&&n>=sizeof(struct sockaddr_in6))return IN6_IS_ADDR_LOOPBACK(&((const struct sockaddr_in6*)a)->sin6_addr);
 return 0;
}
int connect(int fd,const struct sockaddr *a,socklen_t n){
 static int (*next)(int,const struct sockaddr*,socklen_t);
 if(!next)next=dlsym(RTLD_NEXT,"connect");
 if(!local(a,n)){const char b[]="[shiftproof] non-loopback connection refused\n";write(2,b,sizeof(b)-1);errno=EPERM;return -1;}
 return next(fd,a,n);
}
ssize_t sendto(int fd,const void *b,size_t s,int f,const struct sockaddr *a,socklen_t n){
 static ssize_t (*next)(int,const void*,size_t,int,const struct sockaddr*,socklen_t);
 if(!next)next=dlsym(RTLD_NEXT,"sendto");
 if(!local(a,n)){errno=EPERM;return -1;}
 return next(fd,b,s,f,a,n);
}
