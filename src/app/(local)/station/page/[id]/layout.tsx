/** One page serves every id (the page reads it from the address bar, the data is on this device):
 *  built once, and each id is kept on the CDN after its first opening. */
export const dynamicParams = true;
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function IdLayout({ children }: { children: React.ReactNode }) {
  return children;
}
