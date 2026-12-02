/* SPDX-License-Identifier: MIT */
/* Original freestanding CDCL solver. Literal 2*v is negative, 2*v+1 positive. */
typedef unsigned char u8;
#define V 180000
#define C 1000000
#define L 12000000
static int arena[L],offsets[C],sizes[C],next[2*C],heads[2*V];
static int level[V],reason[V],trail[V],limits[V],heap[V],position[V];
static int learned[V],touched[V],seen[V],memo[V],mark[V],locked[C],quality[C],used[C];
static signed char value[V];
static u8 phase[V];
static double activity[V],increment;
static int n,nc,top,original,nh,nt,qhead,depth,conflicts,stamp;
void *memset(void *p,int c,unsigned long len){u8 *s=p;for(unsigned long i=0;i<len;i++)s[i]=(u8)c;return p;}
void *memcpy(void *p,const void *q,unsigned long len){u8 *d=p;const u8 *s=q;for(unsigned long i=0;i<len;i++)d[i]=s[i];return p;}
int get_arena(void){return (int)arena;}
int get_offsets(void){return (int)offsets;}
int get_sizes(void){return (int)sizes;}
int get_activity(void){return (int)activity;}
int get_phase(void){return (int)phase;}
int get_values(void){return (int)value;}
int get_conflicts(void){return conflicts;}
static int better(int a,int b){return activity[a]>activity[b]||(activity[a]==activity[b]&&a<b);}
static void up(int p){int v=heap[p];while(p){int q=(p-1)/2;if(!better(v,heap[q]))break;heap[p]=heap[q];position[heap[p]]=p;p=q;}heap[p]=v;position[v]=p;}
static void insert(int v){if(position[v]<0){position[v]=nh;heap[nh++]=v;up(nh-1);}}
static int pop(void){
  int v=heap[0],last=heap[--nh],p=0;position[v]=-1;
  if(nh){while(2*p+1<nh){int c=2*p+1;if(c+1<nh&&better(heap[c+1],heap[c]))c++;
    if(!better(heap[c],last))break;heap[p]=heap[c];position[heap[p]]=p;p=c;}
    heap[p]=last;position[last]=p;}return v;
}
static int truth(int l){return value[l/2]==(l&1);}
static int enqueue(int l,int why){int v=l/2;if(value[v]>=0)return truth(l);
  value[v]=l&1;phase[v]=l&1;level[v]=depth;reason[v]=why;trail[nt++]=l;return 1;}
static void watch(int c,int side){int node=2*c+side,l=arena[offsets[c]+side];next[node]=heads[l];heads[l]=node;}
static int propagate(void){
  while(qhead<nt){int l=trail[qhead++]^1,*link=&heads[l];
    while(*link>=0){int node=*link,c=node/2,side=node&1,len=sizes[c],*a=arena+offsets[c],other=side^1;
      if(!len){*link=next[node];continue;}
      if(truth(a[other])){link=&next[node];continue;}
      int j=2;while(j<len&&value[a[j]/2]>=0&&!truth(a[j]))j++;
      if(j<len){int replacement=a[j];a[j]=a[side];a[side]=replacement;*link=next[node];watch(c,side);}
      else {if(!enqueue(a[other],c+1))return c+1;link=&next[node];}
    }
  }return 0;
}
static void backtrack(int to){int stop=limits[to];
  for(int i=nt-1;i>=stop;i--){int v=trail[i]/2;value[v]=-1;level[v]=0;reason[v]=0;insert(v);}
  nt=qhead=stop;depth=to;
}
static int luby(int i){int size=1,power=0;while(size<i+1){size=2*size+1;power++;}
  while(size-1!=i){size=(size-1)/2;power--;i%=size;}return 1<<power;}
static int redundant(int v){
  if(!level[v]||seen[v]||memo[v]==stamp)return 1;
  if(memo[v]==-stamp||!reason[v])return 0;
  int c=reason[v]-1,*a=arena+offsets[c];
  for(int j=0;j<sizes[c];j++)if(a[j]/2!=v&&!redundant(a[j]/2)){memo[v]=-stamp;return 0;}
  memo[v]=stamp;return 1;
}
static void reduce(void){
  for(int c=original;c<nc;c++)locked[c]=0;
  for(int v=0;v<n;v++)if(value[v]>=0&&reason[v])locked[reason[v]-1]=1;
  for(int c=original;c<nc;c++)if(sizes[c]>2&&quality[c]>2&&!locked[c]&&used[c]<conflicts-3000)sizes[c]=0;
}
static void compact(void){int p=0;for(int c=0;c<nc;c++)if(sizes[c]){int old=offsets[c];offsets[c]=p;
  for(int j=0;j<sizes[c];j++)arena[p++]=arena[old+j];}top=p;}
int solve(int variables,int clauses,int literals,int budget){
  n=variables;nc=original=clauses;top=literals;nh=nt=qhead=depth=conflicts=0;increment=1;stamp=1;
  if(n>=V||nc>=C||top>=L)return 0;
  for(int i=0;i<2*n;i++)heads[i]=-1;
  for(int v=0;v<n;v++){value[v]=-1;level[v]=reason[v]=seen[v]=memo[v]=mark[v]=0;position[v]=-1;}
  for(int v=1;v<n;v++)insert(v);enqueue(1,0);
  for(int c=0;c<nc;c++){quality[c]=used[c]=0;if(!sizes[c])return -1;
    if(sizes[c]==1){if(!enqueue(arena[offsets[c]],c+1))return -1;}else {watch(c,0);watch(c,1);}}
  int until=64,restarts=0;
  for(;;){int conflict=propagate();
    if(conflict){conflicts++;until--;stamp=conflicts+1;if(!depth)return -1;if(conflicts>budget)return 0;
      int len=1,ntouched=0,open=0,index=nt-1,pivot=-1;
      do {int c=conflict-1,*a=arena+offsets[c];used[c]=conflicts;
        for(int j=0;j<sizes[c];j++){int l=a[j],v=l/2;if(v==pivot/2&&pivot>=0)continue;
          if(seen[v]||!level[v])continue;seen[v]=1;touched[ntouched++]=v;activity[v]+=increment;
          if(position[v]>=0)up(position[v]);if(level[v]==depth)open++;else learned[len++]=l;}
        while(index>=0&&!seen[trail[index]/2])index--;if(index<0)return -2;
        pivot=trail[index--];seen[pivot/2]=0;open--;conflict=reason[pivot/2];
      }while(open>0);
      learned[0]=pivot^1;for(int i=0;i<ntouched;i++)seen[touched[i]]=0;
      for(int i=0;i<len;i++)seen[learned[i]/2]=1;
      int size=1;for(int i=1;i<len;i++){int v=learned[i]/2;seen[v]=0;if(!redundant(v)){seen[v]=1;learned[size++]=learned[i];}}
      len=size;for(int i=0;i<ntouched;i++)seen[touched[i]]=0;seen[pivot/2]=0;
      int back=0,second=1,lbd=0;
      for(int i=0;i<len;i++){int lev=level[learned[i]/2];if(mark[lev]!=stamp){mark[lev]=stamp;lbd++;}
        if(i&&lev>back){back=lev;second=i;}}
      if(len>1){int tmp=learned[1];learned[1]=learned[second];learned[second]=tmp;}backtrack(back);
      if(top+len>=L){reduce();compact();if(top+len>=L)return 0;}if(nc>=C)return 0;
      int c=nc++;offsets[c]=top;sizes[c]=len;quality[c]=lbd;used[c]=conflicts;
      for(int i=0;i<len;i++)arena[top++]=learned[i];if(len>1){watch(c,0);watch(c,1);}enqueue(learned[0],c+1);
      increment/=0.8;if(increment>1e100){for(int v=0;v<n;v++)activity[v]*=1e-100;increment*=1e-100;}
      if(conflicts%10000==0)reduce();continue;
    }
    if(until<=0&&depth){backtrack(0);until=64*luby(++restarts);continue;}
    while(nh&&value[heap[0]]>=0)pop();if(!nh)return 1;
    int v=pop();limits[depth++]=nt;enqueue(2*v+phase[v],0);
  }
}
/* Exact line reachability and failed-literal/common-consequence probing. */
static int pw,ph,pc,plen[140],pruns[140][71],calls;
static u8 rootgrid[5000],probe[2][5000],cachecells[140][16][70],cacheanswer[140][16][70];
static unsigned cachehash[140][16];
static int cachevalid[140][16],cachecursor[140];
static int indexof(int k,int x){return k<ph?k*pw+x:x*pw+k-ph;}
static int pline(u8 *g,int k,u8 *answer){
  int len=k<ph?pw:ph,m=plen[k],stride=len+1,size=(m+1)*stride;
  u8 cells[70];unsigned hash=2166136261u;
  for(int x=0;x<len;x++){cells[x]=g[indexof(k,x)];hash=(hash^cells[x])*16777619u;}
  for(int s=0;s<16;s++)if(cachevalid[k][s]&&cachehash[k][s]==hash){
    int equal=1;for(int x=0;x<len;x++)if(cachecells[k][s][x]!=cells[x]){equal=0;break;}
    if(equal){for(int x=0;x<len;x++)answer[x]=cacheanswer[k][s][x];return cachevalid[k][s]>0;}}
  calls++;
  u8 f[5112],b[5112],empty[70];int bad[71],diff[71];
  for(int i=0;i<size;i++)f[i]=b[i]=0;
  bad[0]=0;for(int x=0;x<len;x++){bad[x+1]=bad[x]+(cells[x]==1);empty[x]=0;diff[x]=0;}diff[len]=0;f[0]=1;
  for(int j=0;j<=m;j++)for(int x=0;x<=len;x++){
    int t=j*stride+x;if(!f[t])continue;
    if(x<len&&cells[x]!=2)f[t+1]=1;
    if(j<m){int y=x+pruns[k][j];if(y<=len&&bad[x]==bad[y]&&(y==len||cells[y]!=2))f[(j+1)*stride+(y<len?y+1:y)]=1;}}
  int valid=f[m*stride+len];
  if(valid){b[m*stride+len]=1;
    for(int j=m;j>=0;j--)for(int x=len;x>=0;x--){int t=j*stride+x;if(!f[t])continue;
      if(x<len&&cells[x]!=2&&b[t+1]){b[t]=1;empty[x]=1;}
      if(j<m){int y=x+pruns[k][j];
        if(y<=len&&bad[x]==bad[y]&&(y==len||cells[y]!=2)&&b[(j+1)*stride+(y<len?y+1:y)]){
          b[t]=1;diff[x]++;diff[y]--;if(y<len)empty[y]=1;}}}
    int filled=0;for(int x=0;x<len;x++){filled+=diff[x];answer[x]=empty[x]|(filled>0?2:0);}}
  int s=cachecursor[k]++%16;cachevalid[k][s]=valid?1:-1;cachehash[k][s]=hash;
  for(int x=0;x<len;x++){cachecells[k][s][x]=cells[x];cacheanswer[k][s][x]=valid?answer[x]:0;}return valid;
}
static int ppropagate(u8 *g,int first,int second){
  int queue[11000],begin=0,end=0;u8 pending[140],answer[70];
  for(int k=0;k<pc;k++)pending[k]=0;
  if(first<0){for(int k=0;k<pc;k++){queue[end++]=k;pending[k]=1;}}
  else {queue[end++]=first;pending[first]=1;queue[end++]=second;pending[second]=1;}
  while(begin<end){int k=queue[begin++];pending[k]=0;if(!pline(g,k,answer))return 0;
    int len=k<ph?pw:ph;
    for(int x=0;x<len;x++){int p=indexof(k,x),v=answer[x];
      if(!g[p]&&v!=3){g[p]=v;int other=k<ph?ph+p%pw:p/pw;if(!pending[other]){pending[other]=1;queue[end++]=other;}}}}
  return 1;
}
int get_grid(void){return (int)rootgrid;}
int presolve(int w,int h,int budget){
  pw=w;ph=h;pc=w+h;calls=0;if(w<1||h<1||w>70||h>70)return -1;
  int pos=0,total=w*h;
  for(int k=0;k<pc;k++){plen[k]=arena[pos++];for(int j=0;j<plen[k];j++)pruns[k][j]=arena[pos++];
    cachecursor[k]=0;for(int s=0;s<16;s++)cachevalid[k][s]=0;}
  for(int p=0;p<total;p++)rootgrid[p]=0;if(!ppropagate(rootgrid,-1,0))return -1;
  int change=1;
  while(change&&calls<budget){change=0;
    for(int p=0;p<total&&calls<budget;p++)if(!rootgrid[p]){int ok[2];
      for(int v=0;v<2;v++){for(int i=0;i<total;i++)probe[v][i]=rootgrid[i];probe[v][p]=v+1;ok[v]=ppropagate(probe[v],p/pw,ph+p%pw);}
      if(!ok[0]&&!ok[1])return -1;
      if(!ok[0]||!ok[1]){int v=ok[0]?0:1;for(int i=0;i<total;i++)rootgrid[i]=probe[v][i];change=1;}
      else {int common=0;
        for(int i=0;i<total;i++)if(!rootgrid[i]&&probe[0][i]&&probe[0][i]==probe[1][i]){rootgrid[i]=probe[0][i];common=1;}
        if(common){if(!ppropagate(rootgrid,-1,0))return -1;change=1;}}}}
  return calls;
}

