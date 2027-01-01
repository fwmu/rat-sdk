// The badge's own Lua (32-bit numbers, same limits) on a computer: run FILE [ARGS]. Counts instructions per call of `budget(f)`.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lua.h"
#include "lauxlib.h"
#include "lualib.h"
static long spent;
int lh_cstack_check(void) { return 0; }
void lh_charge_steps(lua_State *L, unsigned int n) { (void)L; spent += n; }
void lh_thread_new(lua_State *L) { (void)L; }
static void hook(lua_State *L, lua_Debug *d) { (void)L; (void)d; spent += 100; }
static int l_read(lua_State *L) { FILE *f = fopen(luaL_checkstring(L, 1), "rb"); if (!f) return 0; luaL_Buffer b; luaL_buffinit(L, &b); char t[4096]; size_t n; while ((n = fread(t, 1, sizeof t, f))) luaL_addlstring(&b, t, n); fclose(f); luaL_pushresult(&b); return 1; }
static int l_load(lua_State *L) { size_t n; const char *s = luaL_checklstring(L, 1, &n); if (luaL_loadbuffer(L, s, n, luaL_checkstring(L, 2))) return lua_error(L); return 1; }
static int l_spent(lua_State *L) { lua_pushinteger(L, (lua_Integer)spent); spent = 0; return 1; }
int main(int c, char **v) {
  lua_State *L = luaL_newstate(); static const luaL_Reg libs[] = {{"_G", luaopen_base}, {"coroutine", luaopen_coroutine}, {"string", luaopen_string}, {"table", luaopen_table}, {"math", luaopen_math}, {"utf8", luaopen_utf8}, {0, 0}};
  for (const luaL_Reg *l = libs; l->func; l++) { luaL_requiref(L, l->name, l->func, 1); lua_pop(L, 1); }
  lua_register(L, "readfile", l_read); lua_register(L, "compile", l_load); lua_register(L, "spent", l_spent); lua_sethook(L, hook, LUA_MASKCOUNT, 100);
  lua_newtable(L); for (int i = 2; i < c; i++) { lua_pushstring(L, v[i]); lua_rawseti(L, -2, i - 1); } lua_setglobal(L, "arg");
  if (luaL_loadfile(L, v[1]) || lua_pcall(L, 0, 0, 0)) { fprintf(stderr, "%s\n", lua_tostring(L, -1)); return 1; } return 0;
}
