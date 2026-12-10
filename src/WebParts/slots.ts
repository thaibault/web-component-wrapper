// -*- coding: utf-8 -*-
/** @module WebParts/slots */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {Mapping} from 'clientnode'

import {replace, unwrap} from 'clientnode'

import type Web from '../Web'
// endregion
/**
 * Component properties and methods needed to grab and apply slots.
 */
export type SlotsComponent = Node & Pick<
    Web,
    'childNodes' |
    'evaluateDomNodeTemplate' |
    'grabSlotContent' |
    'querySelectorAll' |
    'self' |
    'slots'
>
/**
 * Renders component given slot contents into the given dom node. If
 * expected slots are not given but a fallback is specified, they will be
 * loaded into internal slot mapping.
 * @param component - Component instance owning the slots.
 * @param targetDomNode - Target dom node to render slots into.
 * @param scope - Environment to render slots again if specified.
 */
export const applySlots = (
    component: SlotsComponent,
    targetDomNode: HTMLElement,
    scope: Mapping<unknown>
): void => {
    for (const domNode of Array.from(
        targetDomNode.querySelectorAll<HTMLSlotElement>('slot')
    )) {
        const name: null | string = domNode.getAttribute('name')
        if (name === null || name === 'default')
            if (component.slots.default) {
                if (component.self.renderSlots) {
                    if (component.self.evaluateSlots)
                        for (const domNode of component.slots.default)
                            component.evaluateDomNodeTemplate(domNode, scope)

                    replace(
                        domNode,
                        component.slots.default,
                        component.self.trimSlots
                    )
                }
            } else
                component.slots.default = unwrap(domNode)
                    .map((domNode: Node): Node =>
                        component.grabSlotContent(domNode)
                    )
        else if (component.slots[name]) {
            if (component.self.renderSlots) {
                if (component.self.evaluateSlots)
                    component.evaluateDomNodeTemplate(
                        component.slots[name], scope
                    )

                replace(
                    domNode, component.slots[name], component.self.trimSlots
                )
            }
        } else
            component.slots[name] = component.grabSlotContent(
                unwrap(domNode)
                    .filter((domNode: Node): boolean =>
                        domNode.nodeName.toLowerCase() !== '#text'
                    )[0]
            ) as HTMLElement
    }
}
/**
 * Determines slot content from the given node.
 * @param component - Component instance owning the slots.
 * @param slot - Node to grab slot content from.
 * @returns Determined slot.
 */
export const grabSlotContent = (
    component: SlotsComponent,
    slot: Node
): Node => {
    /*
        If real (template) code is wrapped in a "textarea" tag, unwrap it
        now. This extra wrapping can be used to avoid first dom rendering
        before template code has been evaluated.
    */
    const element: Element | null =
        (slot as Element).firstElementChild ? slot as Element : null
    if (
        element &&
        element.firstElementChild?.nodeName.toLowerCase() === 'textarea' &&
        (
            !element.firstElementChild.hasAttribute('data-no-template') ||
            element.firstElementChild.getAttribute('data-no-template') ===
                'false'
        )
    ) {
        const content: string =
            (element.firstElementChild as HTMLTextAreaElement).value
        /*
            NOTE: These kinds of slots are always used as a template and
            should therefore be copied in every case.
            NOTE: A flat copy should suffice since we will replace nested
            content.
            NOTE: Remove template content in copied node to avoid rendering
            them before being evaluated. We cannot remove template code
            from the source node since this would make it impossible to
            re-instantiate this slot during whole component
            re-instantiation.
        */
        element.classList.remove('web-component-template')
        const newSlot: Element = element.cloneNode() as Element
        element.classList.add('web-component-template')
        newSlot.innerHTML = ''
        ;(newSlot as Element & {template: string}).template = content
        return newSlot
    }

    return component.self.cloneSlots ? slot.cloneNode(true) : slot
}
/**
 * Saves given slots.
 * @param component - Component instance owning the slots.
 */
export const grabGivenSlots = (component: SlotsComponent): void => {
    component.slots = {}

    for (const slot of Array.from(component.querySelectorAll('[slot]'))) {
        // NOTE: This is how we avoid grabbing slots from nested components.
        let currentElement: Node | null = slot.parentNode
        let skip = true
        while (currentElement) {
            if (currentElement.nodeName.includes('-')) {
                if (currentElement === component)
                    skip = false

                break
            }

            currentElement = currentElement.parentNode
        }
        if (skip)
            continue

        const slotValue = slot.getAttribute('slot')?.trim()
        component.slots[slotValue ?? slot.nodeName.toLowerCase()] =
            component.grabSlotContent(slot) as HTMLElement
    }

    if (component.slots.default)
        component.slots.default =
            ([] as Array<Node>).concat(component.slots.default)
    else
        /*
            NOTE: Without an explicit default slot all child nodes which are
            not assigned to a named slot are used.
        */
        component.slots.default = Array.from(component.childNodes)
            .filter((domNode: Node): boolean =>
                !(domNode as Partial<Element>).hasAttribute?.('slot')
            )
            .map((domNode: Node): Node => component.grabSlotContent(domNode))
}
