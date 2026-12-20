import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Plain GET form: works without JavaScript and keeps the search in the URL. */
export function SearchForm({ q, placeholder, children }: { q: string; placeholder: string; children?: ReactNode }) {
  return (
    <form role="search" className="flex flex-wrap gap-2 max-md:[&>:not(input,button)]:min-w-0 max-md:[&>:not(input,button)]:flex-1 max-md:[&>:not(input,button)]:basis-36">
      <Input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="max-w-xs max-md:max-w-none max-md:basis-full" />
      {children}
      <Button type="submit" variant="outline" className="max-md:ml-auto">
        <Search />
        Cari
      </Button>
    </form>
  );
}
